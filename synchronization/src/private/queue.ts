import Denque from 'denque';
import { Condition, type UntimedWaitOptions, type WaitOptions } from '../condition';
import { Symbol_dispose } from './disposable';
import { waitOptions } from './options';

export interface NonBlockingQueue<T, W> {
    readonly length: number;

    push(data: W): number;
    shift(): T | undefined;
    retain(keep: (data: T) => boolean): number;
}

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

    get length(): number {
        return this._queue.length;
    }

    get closed(): boolean {
        return this._closed !== undefined;
    }

    throwIfClosed(): void {
        if (this.closed) {
            throw this._closed;
        }
    }

    /** Stops all writes. Remaining items can still be read; readers get `reason` once the queue is empty. */
    close(reason: unknown = new DOMException(`${this.constructor.name} is closed`, 'InvalidStateError')): void {
        if (this.closed) {
            return;
        }

        this._closed = reason;
        this._readCondition.close(reason);
        this._closeWriters(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    isEmpty(): boolean {
        return this.length === 0;
    }

    isFull(): boolean {
        return this.length >= this._capacity;
    }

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

    pushOrWait(data: W, options?: UntimedWaitOptions): Promise<number>;
    pushOrWait(data: W, timeout: number | WaitOptions | undefined): Promise<number | undefined>;
    async pushOrWait(data: W, timeout?: number | WaitOptions): Promise<number | undefined> {
        this.throwIfClosed();

        const { signal, expires } = deadline(timeout);

        // Wait until there is space for more, or timeout
        while (this.isFull()) {
            if (!await this._waitForWrite(data, { timeout: remaining(expires), signal })) {
                return undefined;
            }
        }

        return this.push(data);
    }

    shift(): T | undefined {
        // Always call this._queue.shift for fairness
        const result = this._queue.shift();

        if (result !== undefined) {
            this._notifyWriter();
        } else {
            this.throwIfClosed();
        }

        return result;
    }

    shiftOrWait(options?: UntimedWaitOptions): Promise<T>;
    shiftOrWait(timeout: number | WaitOptions | undefined): Promise<T | undefined>;
    async shiftOrWait(timeout?: number | WaitOptions): Promise<T | undefined> {
        const { signal, expires } = deadline(timeout);

        // Wait until there is something to read, or timeout
        while (this.isEmpty()) {
            if (!await this._readCondition.wait({ timeout: remaining(expires), signal })) {
                return undefined;
            }
        }

        return this.shift();
    }

    /**
     * Keeps only the queued items for which `keep` returns `true`, preserving their order. Wakes one blocked writer
     * per removed item. Also works on a closed queue.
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
    const { timeout: ms, signal } = waitOptions(timeout);

    signal?.throwIfAborted();

    return { signal, expires: ms !== undefined ? performance.now() + ms : undefined };
}

function remaining(expires: number | undefined) {
    return expires !== undefined ? expires - performance.now() : undefined;
}

export class Deque<T> extends Denque<T> implements NonBlockingQueue<T, T> {
    retain(keep: (data: T) => boolean): number {
        const kept = this.toArray().filter(keep);
        const removed = this.length - kept.length;

        this.clear();
        kept.forEach((data) => this.push(data));

        return removed;
    }
}
