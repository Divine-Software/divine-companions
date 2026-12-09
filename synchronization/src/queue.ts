import { Condition, FairCondition, type WaitOptions } from './condition';
import { type DRRData, DRRQueue } from './drr-queue';
import { BlockingQueue, Deque } from './private/queue';

export class Queue<T> extends BlockingQueue<T, T> {
    private _writeCondition = new Condition();

    constructor(capacity?: number) {
        super(new Deque(), capacity);
    }

    protected _waitForWrite(_data: T, options: WaitOptions): Promise<boolean> {
        return this._writeCondition.wait(options);
    }

    protected _notifyWriter(): void {
        this._writeCondition.notify();
    }

    protected _closeWriters(reason: unknown): void {
        this._writeCondition.close(reason);
    }
}

export class FairQueue<T> extends BlockingQueue<T, DRRData<T>> {
    private _writeCondition = new FairCondition();

    constructor(capacity?: number) {
        super(new DRRQueue<T>(), capacity);
    }

    protected _waitForWrite(data: DRRData<T>, options: WaitOptions): Promise<boolean> {
        return this._writeCondition.wait(data.id, options);
    }

    protected _notifyWriter(): void {
        this._writeCondition.notify();
    }

    protected _closeWriters(reason: unknown): void {
        this._writeCondition.close(reason);
    }
}
