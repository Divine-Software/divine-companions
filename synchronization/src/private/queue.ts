import Denque from 'denque';
import { Condition } from '../condition';

export interface NonBlockingQueue<T, W> {
    readonly length: number;

    push(data: W): number;
    shift(): T | undefined;
}

export interface FilterableQueue<T, W> extends NonBlockingQueue<T, W> {
    filter(keep: (data: T) => boolean): void;
}

export abstract class BlockingQueue<T, W> implements NonBlockingQueue<T, W>{
    private   _readCondition  = new Condition();

    constructor(private _queue: NonBlockingQueue<T, W>, protected _capacity = Number.MAX_SAFE_INTEGER) {
        if (!Number.isSafeInteger(this._capacity) || this._capacity < 1) {
            throw new RangeError('Capacity must be a positive integer');
        }
    }

    protected abstract _waitForWrite(data: W, timeout?: number): Promise<boolean>;
    protected abstract _notifyWriter(all: boolean): void;

    get length(): number {
        return this._queue.length;
    }

    close(): void {
        this._capacity = -1;
        this._readCondition.notifyAll();
        this._notifyWriter(true);
    }

    isEmpty(): boolean {
        if (this._capacity < 0) {
            throw new DOMException('Queue is closed', 'InvalidStateError');
        } else {
            return this.length === 0;
        }
    }

    isFull(): boolean {
        if (this._capacity < 0) {
            throw new DOMException('Queue is closed', 'InvalidStateError');
        } else {
            return this.length >= this._capacity;
        }
    }

    push(data: W): number {
        if (this.isFull()) {
            throw new RangeError(`Maximum queue capacity (${this._capacity}) reached`);
        } else if (data === undefined) {
            throw new TypeError(`Queue cannot contain 'undefined' elements`);
        }

        const result = this._queue.push(data);
        this._readCondition.notify();

        return result;
    }

    pushOrWait(data: W): Promise<number>;
    pushOrWait(data: W, timeout?: number): Promise<number | undefined>;
    async pushOrWait(data: W, timeout?: number): Promise<number | undefined> {
        const expires = timeout !== undefined ? Date.now() + timeout : undefined;

        // Wait until there is space for more, or timeout
        while (this.isFull() && await this._waitForWrite(data, expires && expires - Date.now()));

        return this.isFull() ? undefined /* Timeout */ : this.push(data);
    }

    shift(): T | undefined {
        this.isEmpty(); // Throw if closed (but always call this._queue.shift for fairness)

        const result = this._queue.shift();

        if (result !== undefined) {
            this._notifyWriter(false);
        }

        return result;
    }

    shiftOrWait(): Promise<T>;
    shiftOrWait(timeout?: number): Promise<T | undefined>;
    async shiftOrWait(timeout?: number): Promise<T | undefined> {
        const expires = timeout !== undefined ? Date.now() + timeout : undefined;

        // Wait until there is something to read, or timeout
        while (this.isEmpty() && await this._readCondition.wait(expires && expires - Date.now()));

        return this.isEmpty() ? undefined /* Timeout */ : this.shift();
    }
}

export class Deque<T> extends Denque<T> implements FilterableQueue<T, T> {
    filter(keep: (data: T) => boolean): void {
        const kept = this.toArray().filter(keep);

        this.clear();
        kept.forEach((data) => this.push(data));
    }
}
