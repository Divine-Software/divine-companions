import { type AsyncHooksRuntime, currentFiber, enableDefaultBackend, enableNodeBackend, enableZoneBackend, execInFiber, FIBER_STATE, type FiberEntry, type FiberResult, FiberSignal, type FiberState, type ZoneRuntime } from './private/fiber.ts';
import { Symbol_asyncDispose } from './private/utils.ts';

export type { FiberEntry, FiberResult };

let fiberCounter = 0;

/** Lifecycle state of a {@link Fiber}. */
export type FiberStatus = 'pending' | 'running' | 'completed' | 'aborted' | 'failed';

/** Options accepted by the {@link Fiber} constructor. */
export interface FiberOptions {
    /** Optional display name. Defaults to `Fiber #<id>`. */
    name?: string | undefined;

    /** External `AbortSignal` linked to this fiber's cancellation. */
    signal?: AbortSignal | undefined;

    /** Whether to inherit cancellation from the parent {@link Fiber}. Defaults to `true`. */
    fiberSignal?: boolean | undefined;
}

/**
 * A lightweight asynchronous execution context with fiber-local storage and cooperative cancellation.
 *
 * A fiber runs its entry function once when {@link Fiber.start | start} is called, inheriting a snapshot of
 * recursive {@link FiberLocal} values and cancellation from the fiber that started it (unless
 * `{ fiberSignal: false }` is passed). Blocking waits on this library's synchronization primitives automatically
 * observe the current fiber's cancellation unless opted out with `{ fiberSignal: false }`.
 *
 * @template A  Argument tuple accepted by the entry function and {@link Fiber.start | start}.
 * @template R  Return type of the entry function.
 */
export class Fiber<A extends unknown[] = unknown[], R = unknown> {
    /**
     * Explicitly selects the async-context backend used by all fibers.
     *
     * If not called, the first {@link Fiber.start | start} call automatically enables `'node'`
     * (`AsyncLocalStorage`) when available, falling back to `'zone'` (Zone.js). Once a backend has been enabled,
     * it cannot be changed.
     *
     * Pass `runtime` to supply `node:async_hooks` (for example on Node.js versions before 20.16 where
     * `process.getBuiltinModule` is unavailable) or a `Zone` object explicitly.
     *
     * @param  backend     The backend to enable (`'node'` or `'zone'`).
     * @param  runtime     Optional backend runtime (`node:async_hooks` for `'node'`, `Zone` for `'zone'`).
     * @throws {TypeError} If `backend` is not `'node'` or `'zone'`.
     * @throws {Error}     If a backend is already enabled or the requested backend is unavailable.
     */
    static enable(backend: 'node', runtime?: AsyncHooksRuntime): void;
    static enable(backend: 'zone', runtime?: ZoneRuntime): void;
    static enable(backend: 'node' | 'zone', runtime?: AsyncHooksRuntime | ZoneRuntime): void {
        switch (backend) {
            case 'node': enableNodeBackend(runtime as AsyncHooksRuntime | undefined); break;
            case 'zone': enableZoneBackend(runtime as ZoneRuntime | undefined); break;
            default:     throw new TypeError(`Unknown fiber backend: ${backend}`);
        }
    }

    /** The currently executing fiber, or `undefined` outside any fiber context. */
    static get current(): Fiber | undefined {
        return currentFiber();
    }

    private [FIBER_STATE]: FiberState<A, R>;

    /** Unique monotonic identifier assigned when the fiber was constructed. */
    readonly id: number;

    /** Human-readable name for diagnostics and Zone.js labels. */
    readonly name: string;

    /** Current lifecycle state of the fiber. */
    get status(): FiberStatus {
        return this[FIBER_STATE].status;
    }

    /**
     * An `AbortSignal` that aborts when this fiber or any of its ancestors is aborted.
     *
     * Created lazily on first access; intended for interop with external APIs such as `fetch()` or timers.
     *
     * @throws {RangeError} If accessed while {@link Fiber.status | status} is `'pending'`.
     */
    get signal(): AbortSignal {
        const fState = this[FIBER_STATE];

        if (fState.status === 'pending') {
            throw new RangeError('Cannot get signal before Fiber is started');
        }

        if (!fState.abortSignal) {
            const controller = new AbortController();

            if (fState.abortReason !== undefined) {
                controller.abort(fState.abortReason);
            } else if (fState.status === 'running') {
                fState.abortController = controller;
            }

            fState.abortSignal = controller.signal;
        }

        return fState.abortSignal;
    }

    /** Promise settled with the entry function's outcome, or `undefined` before {@link Fiber.start | start}. */
    get result(): FiberResult<R> | undefined {
        return this[FIBER_STATE].result;
    }

    /**
     * Creates a new pending fiber.
     *
     * @param  mainFn      The entry function executed when {@link Fiber.start | start} is called.
     * @param  options     Optional {@link FiberOptions} (`name`, `signal`, `fiberSignal`).
     * @throws {TypeError} If `mainFn` is not a function.
     */
    constructor(mainFn: FiberEntry<A, R>, options?: FiberOptions) {
        this.id   = fiberCounter++;
        this.name = options?.name ?? `Fiber #${this.id}`;

        if (typeof mainFn !== 'function') {
            throw new TypeError(`No main/entry function provided for ${this.name}`);
        }

        this[FIBER_STATE] = { status: 'pending', mainFn, signal: options?.signal, fiberSignal: options?.fiberSignal, currentSignal: null! };
        this[FIBER_STATE].currentSignal = new FiberSignal(this[FIBER_STATE]);
    }

    /**
     * Starts the fiber with the given arguments. Can only be called once.
     *
     * Snapshots recursive {@link FiberLocal} values and links cancellation from the currently running fiber (unless
     * `{ fiberSignal: false }` was passed) and from any external `AbortSignal` passed to the constructor. The entry
     * function runs on a microtask so {@link Fiber.result | result} is already assigned when it begins. If this fiber,
     * its parent, or its external `signal` was already aborted, the entry function is not invoked and the returned
     * promise rejects with the abort reason.
     *
     * @param  args         Arguments forwarded to the entry function.
     * @throws {RangeError} If the fiber has already been started.
     * @throws {Error}      If no async-context backend is available or Zone.js validation fails.
     * @returns             The fiber's {@link Fiber.result | result} promise.
     */
    start(...args: A): FiberResult<R> {
        const fState      = this[FIBER_STATE];
        const mainFn      = fState.mainFn;      fState.mainFn      = undefined;
        const signal      = fState.signal;      fState.signal      = undefined;
        const fiberSignal = fState.fiberSignal; fState.fiberSignal = undefined;
        const finishFiber = (status: FiberStatus) => {
            fState.status = status;

            delete fState.abortController;
            delete fState.ownedLocalStorage;
            delete fState.inheritedLocalStorage;

            // Don't remove upstream listeners if there are any listeners left, or else parent/signal -> this -> child
            // propagation breaks.
            if (!fState.abortListeners?.size) {
                fState.removeAbortListeners?.();
            }
        };

        if (!mainFn) {
            throw new RangeError(`${this.name} has already been started`);
        } else if (fState.status === 'aborted') {
            return fState.result = Promise.reject(fState.abortReason);
        } else try {
            enableDefaultBackend();

            const pState = currentFiber()?.[FIBER_STATE];

            if (signal?.aborted) {
                this.abort(signal.reason);  // Signal already aborted; abort this fiber too
                return fState.result = Promise.reject(fState.abortReason);
            } else if (fiberSignal !== false && pState?.abortReason !== undefined) {
                this.abort(pState.abortReason);  // Parent already aborted; abort this fiber too
                return fState.result = Promise.reject(fState.abortReason);
            }

            // Snapshot inheritable locals
            fState.ownedLocalStorage = new Map();
            fState.inheritedLocalStorage = new Map(pState?.inheritedLocalStorage);

            const cleanups: Array<() => void> = [];

            if (fiberSignal !== false && pState) {
                // Propagate abort from parent to this fiber
                const propagateParentAbort = (reason: unknown) => this.abort(reason);

                pState.currentSignal.addEventListener('abort', propagateParentAbort);
                cleanups.push(() => pState.currentSignal.removeEventListener('abort', propagateParentAbort));
            }

            if (signal) {
                // Propagate abort from external AbortSignal to this fiber
                const propagateSignalAbort = () => this.abort(signal.reason);

                signal.addEventListener('abort', propagateSignalAbort, { once: true });
                cleanups.push(() => signal.removeEventListener('abort', propagateSignalAbort));
            }

            if (cleanups.length) {
                fState.removeAbortListeners = () => {
                    delete fState.removeAbortListeners;
                    for (const cleanup of cleanups) {
                        cleanup();
                    }
                };
            }

            fState.status = 'running';
            fState.result = execInFiber(this, mainFn, ...args)
                .then((res) => {
                    finishFiber('completed');
                    return res;
                }, (err) => {
                    finishFiber(fState.abortReason !== undefined && Object.is(err, fState.abortReason) ? 'aborted' : 'failed');
                    throw err;
                });

            return fState.result;
        } catch (err) {
            delete fState.result;
            finishFiber('failed');
            throw err;
        }
    }

    /**
     * Cooperatively aborts this fiber and all of its running descendants.
     *
     * Subsequent calls after the first abort are ignored. Calling `abort()` before {@link Fiber.start | start}
     * prevents the entry function from running when started.
     *
     * @param reason  The abort reason. Defaults to an `AbortError` DOM exception.
     */
    abort(reason: unknown = new DOMException('This operation was aborted', 'AbortError')): void {
        const fState = this[FIBER_STATE];

        if (fState.abortReason === undefined) {
            if (fState.status === 'pending') {
                fState.status = 'aborted'; // Abort immediately if pending
                fState.abortReason = reason;
                fState.abortController?.abort(reason);
            } else if (fState.status === 'running') {
                fState.abortReason = reason;
                fState.abortController?.abort(reason);
            }

            fState.removeAbortListeners?.();
            delete fState.abortController;

            const listeners = fState.abortListeners ?? [];
            delete fState.abortListeners;

            for (const listener of listeners) {
                listener(reason);
            }
        }
    }

    /**
     * Aborts the fiber and waits for it to settle.
     *
     * Rejections matching the fiber's abort status are swallowed; any other failure from the entry function or its
     * cleanup is rethrown. If the fiber was never started, it is marked aborted and this method resolves immediately.
     *
     * @param  reason     The close/abort reason. Defaults to an `InvalidStateError` DOM exception.
     * @throws {unknown}  Any non-abort error thrown by the fiber while settling.
     */
    async close(reason: unknown = new DOMException(`${this.name} is closed`, 'InvalidStateError')): Promise<void> {
        this.abort(reason);

        try {
            await this.result;
        } catch (err) {
            if (this.status !== 'aborted') {
                throw err;
            }
        }
    }

    /** Closes the fiber with the default close reason. */
    [Symbol_asyncDispose](): Promise<void> {
        return this.close();
    }
}

/**
 * Per-fiber storage slot accessed through {@link FiberLocal.get | get}, {@link FiberLocal.tryGet | tryGet},
 * and {@link FiberLocal.set | set}.
 *
 * When {@link FiberLocal.recursive | recursive} is `true`, values set in a parent fiber are shallow-copied into
 * child fibers at {@link Fiber.start | start}; subsequent updates in either fiber do not affect the other.
 *
 * @template T  The value type stored in each fiber.
 */
export class FiberLocal<T> {
    private _key;

    /** Optional human-readable name for this fiber-local key. */
    readonly name: string | undefined;

    /** Whether child fibers inherit a snapshot of the starter fiber's value at {@link Fiber.start | start}. */
    readonly recursive: boolean;

    /**
     * Creates a new fiber-local storage key.
     *
     * @param  _initializer  Called once per fiber on the first {@link FiberLocal.get | get} (or
     *                       {@link FiberLocal.tryGet | tryGet}) when no value has been set or inherited.
     * @param  name          Optional human-readable name, also used as the internal symbol description.
     * @param  recursive     When `true`, child fibers inherit a snapshot of the starter fiber's value at `start()`.
     * @throws {TypeError}   If `_initializer` is not a function.
     */
    constructor(private _initializer: () => T, name?: string, recursive = false) {
        if (typeof _initializer !== 'function') {
            throw new TypeError('Missing or invalid initializer');
        }

        this.name      = name;
        this.recursive = recursive;
        this._key      = Symbol(name);
    }

    /**
     * Returns this fiber's value (initializing it if needed), or `undefined` if called outside an active fiber.
     *
     * @returns  The current fiber's value, or `undefined` outside a running fiber.
     */
    tryGet(): T | undefined {
        return currentFiber()?.[FIBER_STATE].ownedLocalStorage ? this.get() : undefined;
    }

    /**
     * Returns this fiber's value, invoking the initializer and storing its result on first access.
     *
     * @throws {RangeError} If called outside an active fiber context.
     * @returns             The current fiber's value.
     */
    get(): T {
        const fState = currentFiber()?.[FIBER_STATE];
        const flsMap = this.recursive ? fState?.inheritedLocalStorage : fState?.ownedLocalStorage;

        if (!flsMap) {
            throw new RangeError('Cannot get FiberLocal outside Fiber context');
        } else {
            return flsMap.has(this._key)
                ? flsMap.get(this._key) as T
                : this.set(this._initializer());
        }
    }

    /**
     * Replaces this fiber's value without affecting parent or already-started child fibers.
     *
     * @param  val          The value to store for the current fiber.
     * @throws {RangeError} If called outside an active fiber context.
     * @returns             The stored value.
     */
    set(val: T): T {
        const fState = currentFiber()?.[FIBER_STATE];
        const flsMap = this.recursive ? fState?.inheritedLocalStorage : fState?.ownedLocalStorage;

        if (!flsMap) {
            throw new RangeError('Cannot set FiberLocal outside Fiber context');
        } else {
            flsMap.set(this._key, val);
            return val;
        }
    }
}
