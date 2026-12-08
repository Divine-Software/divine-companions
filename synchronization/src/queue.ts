import { Condition, FairCondition } from './condition';
import { type DRRData, DRRQueue } from './drr-queue';
import { BlockingQueue, Deque } from './private/queue';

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
