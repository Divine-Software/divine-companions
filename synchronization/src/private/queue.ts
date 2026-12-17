import Denque from 'denque';
import { Condition, type UntimedWaitOptions, type WaitOptions } from '../condition.ts';
import type { ShiftOptions, UntimedShiftOptions } from '../queue.ts';
import { now, Symbol_dispose, throwIfAborted, waitOptions } from './utils.ts';

/** @internal */
export interface NonBlockingQueue<T, W> {
    readonly length: number;

    push(data: W): number;
    shift(accept?: (data: T) => boolean): T | undefined;
    retain(keep: (data: T) => boolean): number;
}

/** @internal */
export abstract class BlockingQueue<T, W> implements NonBlockingQueue<T, W>{
    private   _readCondition  = new Condition();
    private   _closed: unknown | undefined;

    constructor(private _queue: NonBlockingQueue<T, W>, protected _capacity = Number.MAX_SAFE_INTEGER) {
        if (!Number.isSafeInteger(this._capacity) || this._capacity < 1) {
            throw new RangeError('Capacity must be a positive safe integer');
        }
    }

    protected abstract _waitForWrite(data: W, options: WaitOptions): Promise<boolean>;
    protected abstract _notifyWriter(): void;
    protected abstract _closeWriters(reason: unknown): void;

    /** The number of buffered items. */
    get length(): number {
        return this._queue.length;
    }

    /** Whether the queue has been closed to writes. Buffered items may still be read. */
    get closed(): boolean {
        return this._closed !== undefined;
    }

    /** Throws the close reason if the queue has been closed, even if it still contains items. */
    throwIfClosed(): void {
        if (this.closed) {
            throw this._closed;
        }
    }

    /**
     * Stops all writes and rejects blocked writers. Remaining items can still be read; once the queue is empty,
     * reads fail with the close reason.
     *
     * @param reason  The close reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException(`${this.constructor.name} is closed`, 'InvalidStateError')): void {
        if (this.closed) {
            return;
        }

        this._closed = reason;
        this._readCondition.close(reason);
        this._closeWriters(reason);
    }

    /** Closes the queue with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /** Whether there are no buffered items. */
    isEmpty(): boolean {
        return this.length === 0;
    }

    /** Whether the queue is at capacity. */
    isFull(): boolean {
        return this.length >= this._capacity;
    }

    /**
     * Adds an item without waiting for space.
     *
     * @param  data          The item to enqueue, including its scheduling metadata for a {@link FairQueue}.
     * @throws {unknown}     The close reason if closed.
     * @throws {RangeError}  If the queue is full or a fair queue item has an invalid size.
     * @throws {TypeError}   If the payload is `undefined` or a fair queue item has a non-string flow ID.
     * @returns              The new number of buffered items.
     */
    push(data: W): number {
        this.throwIfClosed();

        if (this.isFull()) {
            throw new RangeError(`Maximum queue capacity (${this._capacity}) reached`);
        } else if (data === undefined) {
            throw new TypeError(`Queue cannot contain 'undefined' elements`);
        }

        const result = this._queue.push(data);
        this._readCondition.notify();

        return result;
    }

    /**
     * Adds an item, waiting for space without a timeout if necessary.
     *
     * @param  data       The item to enqueue, including its scheduling metadata for a {@link FairQueue}.
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason, abort reason, or an item validation error.
     * @returns           The new number of buffered items.
     */
    pushOrWait(data: W, options?: UntimedWaitOptions): Promise<number>;
    /**
     * Adds an item, waiting for space up to the optional timeout.
     *
     * @param  data       The item to enqueue, including its scheduling metadata for a {@link FairQueue}.
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason, abort reason, or an item validation error.
     * @returns           The new number of buffered items, or `undefined` if the wait timed out before enqueueing.
     */
    pushOrWait(data: W, timeout: number | WaitOptions | undefined): Promise<number | undefined>;
    async pushOrWait(data: W, timeout?: number | WaitOptions): Promise<number | undefined> {
        this.throwIfClosed();

        const { signal, fiberSignal, expires } = deadline(timeout);

        // Wait until there is space for more, or timeout
        while (this.isFull()) {
            if (!await this._waitForWrite(data, { timeout: remaining(expires), signal, fiberSignal })) {
                return undefined;
            }
        }

        return this.push(data);
    }

    /**
     * Removes the next item without waiting, even if the queue has been closed.
     *
     * @param  accept     Optional predicate; items for which it returns `false` are discarded without charging flow
     *                    deficit, waking one blocked writer per removed item.
     * @throws {unknown}  The close reason if the queue is both closed and has no accepted items remaining.
     * @returns           The next accepted item, or `undefined` if the queue is open and has no accepted items.
     */
    shift(accept?: (data: T) => boolean): T | undefined {
        const before = this._queue.length;

        try {
            // Always call this._queue.shift for fairness
            const result = this._queue.shift(accept);

            if (result === undefined) {
                this.throwIfClosed();
            }

            return result;
        } finally {
            for (let i = this._queue.length; i < before; ++i) {
                this._notifyWriter();
            }
        }
    }

    /**
     * Removes the next accepted item, waiting without a timeout if necessary.
     *
     * @param  options    An optional predicate or {@link UntimedShiftOptions} for cancellation and filtering.
     * @throws {unknown}  Rejects with the close reason if closed and empty, or with the abort reason.
     * @returns           The next accepted item.
     */
    shiftOrWait(options?: ((data: T) => boolean) | UntimedShiftOptions<T>): Promise<T>;
    /**
     * Removes the next accepted item, waiting up to the optional timeout if necessary.
     *
     * @param  timeout    Milliseconds to wait, or {@link ShiftOptions} for timeout, cancellation, and filtering.
     * @throws {unknown}  Rejects with the close reason if closed and empty, or with the abort reason.
     * @returns           The next accepted item, or `undefined` on timeout.
     */
    shiftOrWait(timeout: number | ShiftOptions<T> | undefined): Promise<T | undefined>;
    async shiftOrWait(options?: ((data: T) => boolean) | number | ShiftOptions<T>): Promise<T | undefined> {
        const accept = typeof options === 'function' ? options : typeof options === 'object' ? options.accept : undefined;
        const { signal, fiberSignal, expires } = deadline(typeof options === 'function' ? undefined : options);

        // Wait until an accepted item is available, or timeout
        for (;;) {
            const result = this.shift(accept);

            if (result !== undefined) {
                return result;
            } else if (!await this._readCondition.wait({ timeout: remaining(expires), signal, fiberSignal })) {
                return undefined;
            }
        }
    }

    /**
     * Keeps only the queued items for which `keep` returns `true`, preserving FIFO order within the queue or flow.
     * Wakes one blocked writer per removed item if enough writers are waiting. Also works on a closed queue.
     *
     * @param  keep  Returns `true` to keep an item and `false` to remove it.
     * @returns      The number of removed items.
     */
    retain(keep: (data: T) => boolean): number {
        const removed = this._queue.retain(keep);

        for (let i = 0; i < removed; ++i) {
            this._notifyWriter();
        }

        return removed;
    }
}

function deadline(timeout: number | WaitOptions | undefined) {
    const opts = waitOptions(timeout);

    throwIfAborted(opts);

    return { signal: opts.signal, fiberSignal: opts.fiberSignal, expires: opts.timeout !== undefined ? now() + opts.timeout : undefined };
}

function remaining(expires: number | undefined) {
    return expires !== undefined ? expires - now() : undefined;
}

/** @internal */
export class Deque<T> extends Denque<T> implements NonBlockingQueue<T, T> {
    override shift(accept?: (data: T) => boolean): T | undefined {
        if (!accept) {
            return super.shift();
        }

        while (!this.isEmpty()) {
            if (accept(this.peekFront()!)) {
                return super.shift();
            } else {
                super.shift();
            }
        }

        return undefined;
    }

    retain(keep: (data: T) => boolean): number {
        const kept = this.toArray().filter(keep);
        const removed = this.length - kept.length;

        this.clear();
        kept.forEach((data) => this.push(data));

        return removed;
    }
}
