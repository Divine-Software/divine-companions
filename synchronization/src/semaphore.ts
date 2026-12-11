import { Condition, FairCondition, type UntimedWaitOptions, type WaitOptions } from './condition';
import { createDisposable, Symbol_dispose, waitOptions } from './private/utils';

/**
 * Counts permits for a shared resource. Pending requests are served in arrival order.
 *
 * Use {@link Semaphore.protect | protect} or dispose the guard from {@link Semaphore.acquire | acquire} to
 * return a permit even when work fails. Manual calls to {@link Semaphore.take | take} or
 * {@link Semaphore.wait | wait} must be paired with {@link Semaphore.signal | signal} on success.
 *
 * @example
 * ```ts
 * import { Semaphore } from '@divine/synchronization';
 *
 * const slots = new Semaphore(2);
 *
 * async function fetchAll(urls: string[]): Promise<string[]> {
 *     // At most two requests are in flight at once
 *     return Promise.all(urls.map((url) => slots.protect(async () => {
 *         const response = await fetch(url);
 *         return response.text();
 *     })));
 * }
 * ```
 */
export class Semaphore {
    private _cond = new Condition();

    /**
     * @param  _value       The initial number of permits.
     * @throws {RangeError} If the count is not a non-negative safe integer.
     */
    constructor(private _value: number) {
        if (!Number.isSafeInteger(_value) || _value < 0) {
            throw new RangeError('Initial semaphore count must be a non-negative safe integer');
        }
    }

    /** The permit balance: positive for available permits, negative for pending requests. */
    get value(): number {
        return this._value;
    }

    /** Whether the semaphore is closed to new acquisitions. */
    get closed(): boolean {
        return this._cond.closed;
    }

    /** Throws the close reason if the semaphore has been closed. */
    throwIfClosed(): void {
        this._cond.throwIfClosed();
    }

    /**
     * Rejects pending and future acquisitions without revoking permits already acquired.
     *
     * @param reason  The rejection reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException('Semaphore is closed', 'InvalidStateError')): void {
        this._cond.close(reason);
    }

    /** Closes the semaphore with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Acquires a permit, runs the callback, and returns the permit when the callback settles.
     *
     * @template T          The resolved type of the callback's result.
     * @param    func       The work to run while holding the permit.
     * @param    options    An optional abort signal for acquisition only.
     * @throws   {unknown}  Rejects with the close reason, abort reason, or callback error.
     * @returns             The callback's result.
     */
    async protect<T>(func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        await this.wait({ signal: options?.signal });

        try {
            return await func();
        } finally {
            this.signal();
        }
    }

    /**
     * Tries to take a permit immediately without waiting.
     *
     * @throws {unknown}  The close reason if closed.
     * @returns           Whether a permit was taken. Return it with {@link Semaphore.signal | signal}.
     */
    take(): boolean {
        this.throwIfClosed();

        if (this._value > 0) {
            --this._value;
            return true;
        }
        else {
            return false;
        }
    }

    /**
     * Takes a permit, waiting if necessary. Return it with {@link Semaphore.signal | signal}.
     *
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` once a permit is taken.
     */
    wait(options?: UntimedWaitOptions): Promise<true>;
    /**
     * Takes a permit, with an optional timeout. Return it with {@link Semaphore.signal | signal} on success.
     *
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` if a permit was taken, or `false` on timeout.
     */
    wait(timeout: number | WaitOptions | undefined): Promise<boolean>;
    async wait(timeout?: number | WaitOptions): Promise<boolean> {
        this.throwIfClosed();
        waitOptions(timeout).signal?.throwIfAborted();

        if (--this._value < 0) {
            try {
                if (!await this._cond.wait(timeout)) {
                    ++this._value; // Undo
                    return false;
                }
            } catch (err) {
                ++this._value; // Undo
                throw err;
            }
        }

        return true;
    }

    /**
     * Takes a permit without a timeout and returns a guard that releases it once when disposed.
     *
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     */
    acquire(options?: UntimedWaitOptions): Promise<Disposable>;
    /**
     * Takes a permit with an optional timeout.
     *
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           A guard that releases the permit once when disposed, or `undefined` on timeout.
     */
    acquire(timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    async acquire(timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return await this.wait(timeout)
            ? createDisposable(() => this.signal())
            : undefined;
    }

    /** Adds one permit, passing it to a pending waiter if one exists. May be called after closure. */
    signal(): void {
        if (++this._value <= 0) {
            this._cond.notify();
        }
    }
}

/**
 * Grants exclusive access to a shared resource, serving pending requests in arrival order.
 *
 * The mutex does not track ownership and is not reentrant. Use {@link Mutex.protect | protect} or
 * {@link Mutex.acquire | acquire} for automatic release, or pair each successful manual lock with
 * {@link Mutex.unlock | unlock}.
 *
 * @example
 * ```ts
 * import { Mutex } from '@divine/synchronization';
 *
 * const lock = new Mutex();
 * let balance = 0;
 *
 * async function deposit(amount: number, audit: (balance: number) => Promise<void>): Promise<void> {
 *     using _guard = await lock.acquire();
 *     balance += amount;
 *     await audit(balance); // No other deposit can interleave here
 * }
 * ```
 */
export class Mutex {
    private _semaphore = new Semaphore(1);

    /** Whether the mutex is closed to new acquisitions. */
    get closed(): boolean {
        return this._semaphore.closed;
    }

    /** Throws the close reason if the mutex has been closed. */
    throwIfClosed(): void {
        this._semaphore.throwIfClosed();
    }

    /**
     * Rejects pending and future acquisitions without interrupting the current holder.
     *
     * @param reason  The rejection reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException('Mutex is closed', 'InvalidStateError')): void {
        this._semaphore.close(reason);
    }

    /** Closes the mutex with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Runs a callback with the lock held and releases it when the callback settles.
     *
     * @template T          The resolved type of the callback's result.
     * @param    func       The work that needs exclusive access.
     * @param    options    An optional abort signal for acquisition only.
     * @throws   {unknown}  Rejects with the close reason, abort reason, or callback error.
     * @returns             The callback's result.
     */
    protect<T>(func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        return this._semaphore.protect(func, options);
    }

    /**
     * Tries to lock immediately without waiting.
     *
     * @throws {unknown}  The close reason if closed.
     * @returns           Whether the lock was acquired. Release it with {@link Mutex.unlock | unlock}.
     */
    tryLock(): boolean {
        return this._semaphore.take();
    }

    /**
     * Takes the lock, waiting if necessary. Release it with {@link Mutex.unlock | unlock}.
     *
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` once the lock is acquired.
     */
    lock(options?: UntimedWaitOptions): Promise<true>;
    /**
     * Takes the lock, with an optional timeout. Release it with {@link Mutex.unlock | unlock} on success.
     *
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` if the lock was acquired, or `false` on timeout.
     */
    lock(timeout: number | WaitOptions | undefined): Promise<boolean>;
    lock(timeout?: number | WaitOptions): Promise<boolean> {
        return this._semaphore.wait(timeout);
    }

    /**
     * Takes the lock without a timeout and returns a guard that unlocks it once when disposed.
     *
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     */
    acquire(options?: UntimedWaitOptions): Promise<Disposable>;
    /**
     * Takes the lock with an optional timeout.
     *
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           A guard that unlocks once when disposed, or `undefined` on timeout.
     */
    acquire(timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    acquire(timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return this._semaphore.acquire(timeout);
    }

    /**
     * Releases a manually acquired lock. May be called after closure.
     *
     * @throws {RangeError}  If the mutex is already unlocked.
     */
    unlock(): void {
        if (this._semaphore.value > 0) {
            throw new RangeError(`Calling unlock() without a previous lock() is not allowed`);
        }

        return this._semaphore.signal();
    }
}

/**
 * Like {@link Semaphore}, but serves pending requests round-robin across active flows, in arrival order within
 * each flow. A flow ID is a scheduling key, not a separate permit pool.
 *
 * @template F  The type of the flow IDs. Defaults to `string`.
 *
 * @example
 * ```ts
 * import { FairSemaphore } from '@divine/synchronization';
 *
 * const slots = new FairSemaphore(2);
 * async function run<T>(accountId: string, work: () => Promise<T>): Promise<T> {
 *     return slots.protect(accountId, work);
 * }
 * ```
 */
export class FairSemaphore<F = string> {
    private _cond = new FairCondition<F>();

    /**
     * @param  _value       The initial number of permits.
     * @throws {RangeError} If the count is not a non-negative safe integer.
     */
    constructor(private _value: number) {
        if (!Number.isSafeInteger(_value) || _value < 0) {
            throw new RangeError('Initial semaphore count must be a non-negative safe integer');
        }
    }

    /** {@inheritDoc Semaphore.value} */
    get value(): number {
        return this._value;
    }

    /** {@inheritDoc Semaphore.closed} */
    get closed(): boolean {
        return this._cond.closed;
    }

    /** {@inheritDoc Semaphore.throwIfClosed} */
    throwIfClosed(): void {
        this._cond.throwIfClosed();
    }

    /** {@inheritDoc Semaphore.close} */
    close(reason: unknown = new DOMException('FairSemaphore is closed', 'InvalidStateError')): void {
        this._cond.close(reason);
    }

    /** Closes the semaphore with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Acquires a permit, runs the callback, and returns the permit when the callback settles.
     *
     * @template T          The resolved type of the callback's result.
     * @param    id         The flow ID used when the request must wait.
     * @param    func       The work to run while holding the permit.
     * @param    options    An optional abort signal for acquisition only.
     * @throws   {unknown}  Rejects with the close reason, abort reason, or callback error.
     * @returns             The callback's result.
     */
    async protect<T>(id: F, func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        await this.wait(id, { signal: options?.signal });

        try {
            return await func();
        } finally {
            this.signal();
        }
    }

    /**
     * Tries to take a permit immediately without joining a flow.
     *
     * @throws {unknown}  The close reason if closed.
     * @returns           Whether a permit was taken. Return it with {@link FairSemaphore.signal | signal}.
     */
    take(): boolean {
        this.throwIfClosed();

        if (this._value > 0) {
            --this._value;
            return true;
        }
        else {
            return false;
        }
    }

    /**
     * Takes a permit, waiting if necessary. Return it with {@link FairSemaphore.signal | signal}.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` once a permit is taken.
     */
    wait(id: F, options?: UntimedWaitOptions): Promise<true>;
    /**
     * Takes a permit, with an optional timeout. Return it with {@link FairSemaphore.signal | signal} on success.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` if a permit was taken, or `false` on timeout.
     */
    wait(id: F, timeout: number | WaitOptions | undefined): Promise<boolean>;
    async wait(id: F, timeout?: number | WaitOptions): Promise<boolean> {
        this.throwIfClosed();
        waitOptions(timeout).signal?.throwIfAborted();

        if (--this._value < 0) {
            try {
                if (!await this._cond.wait(id, timeout)) {
                    ++this._value; // Undo
                    return false;
                }
            } catch (err) {
                ++this._value; // Undo
                throw err;
            }
        }

        return true;
    }

    /**
     * Takes a permit without a timeout and returns a guard that releases it once when disposed.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     */
    acquire(id: F, options?: UntimedWaitOptions): Promise<Disposable>;
    /**
     * Takes a permit with an optional timeout.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           A guard that releases the permit once when disposed, or `undefined` on timeout.
     */
    acquire(id: F, timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    async acquire(id: F, timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return await this.wait(id, timeout)
            ? createDisposable(() => this.signal())
            : undefined;
    }

    /** {@inheritDoc Semaphore.signal} */
    signal(): void {
        if (++this._value <= 0) {
            this._cond.notify();
        }
    }
}

/**
 * Like {@link Mutex}, but serves pending requests round-robin across active flows, in arrival order within
 * each flow. The single lock is shared across all flows; a flow ID does not identify the holder.
 *
 * @template F  The type of the flow IDs. Defaults to `string`.
 *
 * @example
 * ```ts
 * import { FairMutex } from '@divine/synchronization';
 * import type { FileHandle } from 'node:fs/promises';
 *
 * const lock = new FairMutex();
 *
 * async function append(file: FileHandle, tenantId: string, text: string): Promise<void> {
 *     // One busy tenant cannot starve the others while waiting for the lock
 *     await lock.protect(tenantId, () => file.appendFile(text));
 * }
 * ```
 */
export class FairMutex<F = string> {
    private _semaphore = new FairSemaphore<F>(1);

    /** {@inheritDoc Mutex.closed} */
    get closed(): boolean {
        return this._semaphore.closed;
    }

    /** {@inheritDoc Mutex.throwIfClosed} */
    throwIfClosed(): void {
        this._semaphore.throwIfClosed();
    }

    /** {@inheritDoc Mutex.close} */
    close(reason: unknown = new DOMException('FairMutex is closed', 'InvalidStateError')): void {
        this._semaphore.close(reason);
    }

    /** Closes the mutex with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Runs a callback with the lock held and releases it when the callback settles.
     *
     * @template T          The resolved type of the callback's result.
     * @param    id         The flow ID used when the request must wait.
     * @param    func       The work that needs exclusive access.
     * @param    options    An optional abort signal for acquisition only.
     * @throws   {unknown}  Rejects with the close reason, abort reason, or callback error.
     * @returns             The callback's result.
     */
    protect<T>(id: F, func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        return this._semaphore.protect(id, func, options);
    }

    /**
     * Tries to lock immediately without joining a flow.
     *
     * @throws {unknown}  The close reason if closed.
     * @returns           Whether the lock was acquired. Release it with {@link FairMutex.unlock | unlock}.
     */
    tryLock(): boolean {
        return this._semaphore.take();
    }

    /**
     * Takes the lock, waiting if necessary. Release it with {@link FairMutex.unlock | unlock}.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` once the lock is acquired.
     */
    lock(id: F, options?: UntimedWaitOptions): Promise<true>;
    /**
     * Takes the lock, with an optional timeout. Release it with {@link FairMutex.unlock | unlock} on success.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` if the lock was acquired, or `false` on timeout.
     */
    lock(id: F, timeout: number | WaitOptions | undefined): Promise<boolean>;
    lock(id: F, timeout?: number | WaitOptions): Promise<boolean> {
        return this._semaphore.wait(id, timeout);
    }

    /**
     * Takes the lock without a timeout and returns a guard that unlocks it once when disposed.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     */
    acquire(id: F, options?: UntimedWaitOptions): Promise<Disposable>;
    /**
     * Takes the lock with an optional timeout.
     *
     * @param  id         The flow ID used when the request must wait.
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           A guard that unlocks once when disposed, or `undefined` on timeout.
     */
    acquire(id: F, timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    acquire(id: F, timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return this._semaphore.acquire(id, timeout);
    }

    /** {@inheritDoc Mutex.unlock} */
    unlock(): void {
        if (this._semaphore.value > 0) {
            throw new RangeError(`Calling unlock() without a previous lock() is not allowed`);
        }

        return this._semaphore.signal();
    }
}
