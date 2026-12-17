import { Semaphore } from './semaphore.ts'
import { createDisposable, Symbol_dispose } from './private/utils.ts';

/**
 * Brings a fixed number of asynchronous participants together at a reusable rendezvous.
 *
 * Use {@link Barrier.wait | wait} for a single rendezvous, or use both phases to run work after everyone
 * arrives and before anyone starts the next cycle. Each participant must enter both phases exactly once per cycle.
 *
 * @example
 * ```ts
 * import { Barrier } from '@divine/synchronization';
 *
 * const barrier = new Barrier(2);
 * const values: number[] = [];
 * await Promise.all([1, 2].map(async (value) => {
 *     values.push(value);
 *     await barrier.wait();
 *     console.log(values.length); // 2
 * }));
 * ```
 *
 * @see The reusable barrier in [The Little Book of Semaphores](https://greenteapress.com/wp/semaphores/)
 *      by Allen B. Downey.
 */
export class Barrier {
    private _counter = 0;
    private _callers = 0;
    private _turnslide1 = new Semaphore(0);
    private _turnslide2 = new Semaphore(0);

    /**
     * @param  _parties      The number of participants required in each cycle.
     * @throws {RangeError}  If the count is not a positive safe integer.
     */
    constructor(private _parties: number) {
        if (!Number.isSafeInteger(_parties) || _parties < 1) {
            throw new RangeError('Barrier parties must be a positive safe integer');
        }
    }

    /** Whether the barrier has been closed. */
    get closed(): boolean {
        return this._turnslide1.closed;
    }

    /** Throws the close reason if the barrier has been closed. */
    throwIfClosed(): void {
        this._turnslide1.throwIfClosed();
    }

    /**
     * Rejects pending and future waits in either phase.
     *
     * @param reason  The rejection reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException('Barrier is closed', 'InvalidStateError')): void {
        this._turnslide1.close(reason);
        this._turnslide2.close(reason);
    }

    /** Closes the barrier with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Registers this participant's arrival and waits for all participants to arrive.
     *
     * After this resolves, call {@link Barrier.phase2 | phase2} once before entering another cycle.
     *
     * @throws {RangeError}  Rejects if all places in this cycle have already been taken.
     * @throws {unknown}     Rejects with the close reason if the barrier is closed.
     */
    async phase1(): Promise<void> {
        this.throwIfClosed();

        if (this._callers >= this._parties) {
            throw new RangeError('Too many callers entered the barrier');
        }

        ++this._callers;

        if (++this._counter === this._parties) {
            for (let i = 0; i < this._parties; ++i) {
                this._turnslide1.signal();
            }
        }

        await this._turnslide1.wait({ fiberSignal: false });
    }

    /**
     * Waits for all participants to enter the second phase, making the barrier available for the next cycle.
     *
     * Call only after this participant's {@link Barrier.phase1 | phase1} has resolved.
     *
     * @throws {unknown}  Rejects with the close reason if the barrier is closed.
     */
    async phase2(): Promise<void> {
        this.throwIfClosed();

        if (--this._counter === 0) {
            this._callers = 0;

            for (let i = 0; i < this._parties; ++i) {
                this._turnslide2.signal();
            }
        }

        await this._turnslide2.wait({ fiberSignal: false });
    }

    /**
     * Completes both phases without intervening work. Do not also call either phase for this participant and cycle.
     *
     * @throws {RangeError}  Rejects if all places in this cycle have already been taken.
     * @throws {unknown}     Rejects with the close reason if the barrier is closed.
     */
    async wait(): Promise<void> {
        await this.phase1();
        await this.phase2();
    }
}

/**
 * Lets overlapping callers share a single semaphore permit.
 *
 * The first caller takes a permit, others join the same acquisition, and the last caller to release returns the
 * permit. A lightswitch does not serialize its callers; it is useful when a group should act as one semaphore user.
 *
 * @example
 * ```ts
 * import { Lightswitch, Semaphore } from '@divine/synchronization';
 *
 * const resource = new Semaphore(1);
 * const readers = new Lightswitch(resource);
 *
 * async function read<T>(work: () => Promise<T>): Promise<T> {
 *     using _guard = await readers.acquire();
 *     return await work();
 * }
 *
 * // An exclusive writer can use resource.protect() directly.
 * ```
 *
 * @see The lightswitch pattern in [The Little Book of Semaphores](https://greenteapress.com/wp/semaphores/)
 *      by Allen B. Downey.
 */
export class Lightswitch {
    private _waiting = 0;
    private _holders = 0;
    private _acquisition: Promise<true> | undefined;

    /** @param _semaphore  The semaphore from which the group shares one permit. */
    constructor(private _semaphore: Semaphore) {
        // All done
    }

    /**
     * Joins the group and waits for its shared permit. Pair every successful call with
     * {@link Lightswitch.unlock | unlock}.
     *
     * @throws {unknown}  Rejects with the underlying semaphore's close reason.
     */
    async lock(): Promise<void> {
        // Don't let new lockers join an acquisition that succeeded before the semaphore was closed
        this._semaphore.throwIfClosed();

        this._acquisition ??= this._semaphore.wait({ fiberSignal: false });
        ++this._waiting;

        try {
            await this._acquisition;
            ++this._holders;
        } finally {
            if (--this._waiting === 0 && this._holders === 0) {
                this._acquisition = undefined;
            }
        }
    }

    /**
     * Joins the group and waits for its shared permit.
     *
     * @throws {unknown}  Rejects with the underlying semaphore's close reason.
     * @returns           A guard that leaves the group once when disposed.
     */
    async acquire(): Promise<Disposable> {
        await this.lock();
        return createDisposable(() => this.unlock());
    }

    /**
     * Leaves the group, returning its shared permit if this is the last caller.
     *
     * @throws {RangeError}  If no caller has outstanding membership.
     */
    unlock(): void {
        if (this._holders === 0) {
            throw new RangeError(`Calling unlock() without a previous lock() is not allowed`);
        }

        if (--this._holders === 0 && this._waiting === 0) {
            this._acquisition = undefined;
            this._semaphore.signal();
        }
    }
}

/**
 * Allows concurrent readers or one exclusive writer.
 *
 * A writer waiting for active readers to finish holds the entry gate so newly arriving readers cannot keep
 * extending that read group. The lock is not reentrant and does not support upgrading a reader to a writer.
 *
 * @example
 * ```ts
 * import { ReadWriteLock } from '@divine/synchronization';
 *
 * const lock = new ReadWriteLock();
 * const cache = new Map<string, string>();
 *
 * async function get(key: string): Promise<string | undefined> {
 *     return lock.protectReader(() => cache.get(key));
 * }
 *
 * async function put(key: string, value: string): Promise<void> {
 *     using _guard = await lock.acquireWriter();
 *     cache.set(key, value);
 * }
 * ```
 *
 * @see The no-starve readers-writers solution in
 *      [The Little Book of Semaphores](https://greenteapress.com/wp/semaphores/) by Allen B. Downey.
 */
export class ReadWriteLock {
    private _turnslide = new Semaphore(1);
    private _roomEmpty = new Semaphore(1);
    private _readSwitch: Lightswitch;

    /** Creates an unlocked read/write lock. */
    constructor() {
        this._readSwitch = new Lightswitch(this._roomEmpty);
    }

    /** Whether the lock is closed to new acquisitions. */
    get closed(): boolean {
        return this._turnslide.closed;
    }

    /** Throws the close reason if the lock has been closed. */
    throwIfClosed(): void {
        this._turnslide.throwIfClosed();
    }

    /**
     * Rejects blocked and future acquisitions without revoking access already granted.
     *
     * @param reason  The rejection reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException('ReadWriteLock is closed', 'InvalidStateError')): void {
        this._turnslide.close(reason);
        this._roomEmpty.close(reason);
    }

    /** Closes the lock with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Waits for exclusive access.
     *
     * @throws {unknown}  Rejects with the close reason if the lock is closed.
     * @returns           A guard that releases write access once when disposed.
     */
    async acquireWriter(): Promise<Disposable> {
        await this._turnslide.wait({ fiberSignal: false });
        await this._roomEmpty.wait({ fiberSignal: false });
        this._turnslide.signal();

        return createDisposable(() => this._roomEmpty.signal());
    }

    /**
     * Waits for shared read access.
     *
     * @throws {unknown}  Rejects with the close reason if the lock is closed.
     * @returns           A guard that releases read access once when disposed.
     */
    async acquireReader(): Promise<Disposable> {
        await this._turnslide.wait({ fiberSignal: false });
        this._turnslide.signal();
        await this._readSwitch.lock();

        return createDisposable(() => this._readSwitch.unlock());
    }

    /**
     * Runs a callback with exclusive access and releases it when the callback settles.
     *
     * @template T          The resolved type of the callback's result.
     * @param    func       The work that needs exclusive access.
     * @throws   {unknown}  Rejects with the close reason or callback error.
     * @returns             The callback's result.
     */
    async protectWriter<T>(func: () => Promise<T> | T): Promise<T> {
        const guard = await this.acquireWriter();

        try {
            return await func();
        } finally {
            guard[Symbol_dispose]();
        }
    }

    /**
     * Runs a callback with shared read access and releases it when the callback settles.
     *
     * @template T          The resolved type of the callback's result.
     * @param    func       The work that needs read access.
     * @throws   {unknown}  Rejects with the close reason or callback error.
     * @returns             The callback's result.
     */
    async protectReader<T>(func: () => Promise<T> | T): Promise<T> {
        const guard = await this.acquireReader();

        try {
            return await func();
        } finally {
            guard[Symbol_dispose]();
        }
    }
}
