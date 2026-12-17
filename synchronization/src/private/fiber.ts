import type { Fiber, FiberStatus } from '../fiber.ts';
import { AbortSignalLike, currentSignal } from './utils.ts';

/** Entry function signature accepted by {@link Fiber}. */
export type FiberEntry<A extends unknown[] = unknown[], R = unknown> = (...args: A) => R;

/** Promise type returned by {@link Fiber.start} and exposed as {@link Fiber.result}. */
export type FiberResult<R> = Promise<Awaited<R>>;

/** @internal */
export const FIBER_STATE = Symbol("Fiber State");

/** @internal */
export interface FiberState<A extends unknown[] = unknown[], R = unknown> {
    mainFn:                 FiberEntry<A, R> | undefined;
    signal?:                AbortSignal | undefined;
    fiberSignal?:           boolean | undefined;
    status:                 FiberStatus;
    result?:                FiberResult<R>;

    abortReason?:           unknown;
    abortListeners?:        Set<(reason: unknown) => void>;
    removeAbortListeners?:  () => void;
    abortController?:       AbortController;
    abortSignal?:           AbortSignal;
    currentSignal:          FiberSignal<A, R>;

    ownedLocalStorage?:     Map<symbol, unknown>;
    inheritedLocalStorage?: Map<symbol, unknown>;
}

/** @internal */
export class FiberSignal<A extends unknown[] = unknown[], R = unknown> implements AbortSignalLike {
    constructor(private _state: FiberState<A, R>) {}

    get aborted(): boolean {
        return this._state.abortReason !== undefined;
    }

    get reason(): unknown | undefined {
        return this._state.abortReason;
    }

    throwIfAborted(): void {
        if (this._state.abortReason !== undefined) {
            throw this._state.abortReason;
        }
    }

    addEventListener(type: 'abort', listener: (eventOrReason: unknown) => void): void {
        if (this._state.abortReason === undefined) {
            (this._state.abortListeners ??= new Set()).add(listener);
        }
    }

    removeEventListener(type: 'abort', listener: (eventOrReason: unknown) => void): void {
        this._state.abortListeners?.delete(listener);

        if (this._state.abortListeners?.size === 0 && this._state.status !== 'pending' && this._state.status !== 'running') {
            // Last listener (ever) was just removed, so clean up parent/external abort listeners too
            this._state.removeAbortListeners?.();
        }
    };
}

let lookupFiberImpl: (() => Fiber | undefined) | undefined;
let execInFiberImpl: <A extends unknown[], R>(fiber: Fiber<A, R>, mainFn: FiberEntry<A, R>, ...args: A) => FiberResult<R>;

export function currentFiber(): Fiber | undefined {
    const fiber = lookupFiberImpl?.();

    return fiber?.status === 'running' ? fiber : undefined;
}

currentSignal.get = () => currentFiber()?.[FIBER_STATE].currentSignal;

export function execInFiber<A extends unknown[], R>(fiber: Fiber<A, R>, mainFn: FiberEntry<A, R>, ...args: A): FiberResult<R> {
    return execInFiberImpl(fiber, mainFn, ...args);
}

function mainFnEntry<A extends unknown[], R>(fiber: Fiber<A, R>, mainFn: FiberEntry<A, R>, ...args: A): () => FiberResult<R> {
    const fState = fiber[FIBER_STATE];

    return () => Promise.resolve().then(() => {
        if (fState.abortReason !== undefined) {
            throw fState.abortReason;
        }

        return mainFn(...args);
    }) as FiberResult<R>;
}

function assertDisabledBackend() {
    if (lookupFiberImpl !== undefined) {
        throw new Error('Fibers already enabled');
    }
}

export function enableDefaultBackend(): void {
    if (!lookupFiberImpl) {
        try { return enableNodeBackend(); } catch { /* ignore */ }
        try { return enableZoneBackend(); } catch { /* ignore */ }

        lookupFiberImpl = undefined;
        execInFiberImpl = () => { throw new Error('Fibers require Node.js AsyncLocalStorage or Zone.js'); }
    }
}

export function enableNodeBackend(ah?: AsyncHooksRuntime): void {
    assertDisabledBackend();

    try { // Throws if ah.AsyncLocalStorage is missing
        ah ??= globalThis?.process?.getBuiltinModule?.('async_hooks');

        if (!ah?.AsyncLocalStorage) {
            throw new Error('AsyncLocalStorage not available');
        }

        // NodeJS v20.16+ / v22.3+ implementation (or caller-supplied node:async_hooks)
        const als = new ah.AsyncLocalStorage<Fiber>();

        lookupFiberImpl = als.getStore.bind(als);
        execInFiberImpl = (fiber, mainFn, ...args) => als.run(fiber as Fiber, mainFnEntry(fiber, mainFn, ...args));
    } catch (cause) {
        throw Object.assign(new Error(`Failed to enable Node fibers backend: ${cause}`), { cause });
    }
}

export function enableZoneBackend(Zone?: ZoneRuntime): void {
    Zone ??= (globalThis as { Zone?: ZoneRuntime }).Zone;

    assertDisabledBackend();

    if (typeof Zone?.current?.fork === 'function' && typeof Zone?.assertZonePatched === 'function') {
        const fibers = new WeakMap<Zone, Fiber>();

        lookupFiberImpl = () => {
            let fiber: Fiber | undefined;

            for (let current: Zone | null = Zone.current; current && !fiber; current = current.parent) {
                fiber = fibers.get(current);
            }

            return fiber;
        };

        execInFiberImpl = (fiber, mainFn, ...args) => {
            Zone.assertZonePatched();

            if (Object.prototype.toString.call(mainFn) === '[object AsyncFunction]') {
                throw new Error('Zone.js-backed fibers must not use native async/await; downcompile to ES2016 or earlier first');
            }

            const zone = Zone.current.fork({ name: fiber.name });
            fibers.set(zone, fiber as Fiber);
            return zone.run(mainFnEntry(fiber, mainFn, ...args));
        };
    } else {
        throw new Error('Failed to enable Zone fibers backend: Zone.js not detected');
    }
}

/** @internal */
export interface AsyncHooksRuntime {
    AsyncLocalStorage: new <T>() => { getStore(): T | undefined; run<R>(store: T, fn: () => R): R };
}

/** @internal */
export interface Zone {
    readonly parent: Zone | null;

    fork(spec: { name: string }): Zone;
    run<R>(cb: () => R): R;
}

/** @internal */
export interface ZoneRuntime {
    readonly current: Zone;
    assertZonePatched(): void;
}
