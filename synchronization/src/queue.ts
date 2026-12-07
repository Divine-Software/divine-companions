import Deque from 'denque';
import { DRRData, DRRQueue} from './drr-queue';
import { BackingQueue, Condition, FairCondition } from './condition';

export { DRRData } from './drr-queue';

export abstract class BlockingQueue<T, W> {
    private   _readCondition  = new Condition();

    constructor(private _queue: BackingQueue<T, W>, protected _capacity = Number.MAX_SAFE_INTEGER) {
        if (!Number.isInteger(this._capacity) || this._capacity < 1) {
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

export class Queue<T> extends BlockingQueue<T, T> {
    private _writeCondition = new Condition();

    constructor(capacity?: number) {
        super(new Deque(), capacity);
    }

    protected _waitForWrite(_data: T, timeout?: number): Promise<boolean> {
        return this._writeCondition.wait(timeout);
    }

    protected _notifyWriter(all: boolean): void {
        if (all) {
            this._writeCondition.notifyAll();
        } else {
            this._writeCondition.notify();
        }
    }
}

export class FairQueue<T> extends BlockingQueue<T, DRRData<T>> {
    private _writeCondition = new FairCondition();

    constructor(capacity?: number) {
        super(new DRRQueue<T>(), capacity);
    }

    protected _waitForWrite(data: DRRData<T>, timeout?: number): Promise<boolean> {
        return this._writeCondition.wait(data.id, timeout);
    }

    protected _notifyWriter(all: boolean): void {
        if (all) {
            this._writeCondition.notifyAll();
        } else {
            this._writeCondition.notify();
        }
    }
}
