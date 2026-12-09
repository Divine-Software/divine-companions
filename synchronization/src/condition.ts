import { type DRRData, DRRQueue } from './drr-queue';
import { Deque, type FilterableQueue } from './private/queue';

interface Waiter<T> {
    callback: (value: T) => void;
    aborted:  boolean;
}

abstract class SignalBase<T, W> {
    private _aborted = 0;

    constructor(private _value: T | undefined, private _waiters: FilterableQueue<Waiter<T>, W>) {}

    get value(): T | undefined {
        return this._value;
    }

    notify(value: T): boolean {
        if (value === undefined) {
            throw new TypeError(`Signal cannot send 'undefined'`);
        }

        this._value = value;

        for (let waiter = this._waiters.shift(); waiter; waiter = this._waiters.shift()) {
            if (!waiter.aborted) {
                waiter.callback(value);
                return true;
            } else {
                --this._aborted;
            }
        }

        return false;
    }

    notifyAll(value: T): boolean {
        let rc = false;

        while (this.notify(value)) {
            rc = true;
        }

        return rc;
    }

    protected _wait(makeQueueData: (waiter: Waiter<T>) => W, timeout?: number): Promise<T | undefined> {
        return new Promise<T | undefined>((resolve) => {
            let timer = undefined as any;

            const waiter: Waiter<T> = {
                callback: (value: T) => {
                    clearTimeout(timer);
                    resolve(value);
                },

                aborted: false,
            };

            this._waiters.push(makeQueueData(waiter));

            if (timeout !== undefined) {
                const limit = 2 ** 31 - 1;
                const until = Date.now() + timeout;
                const rearm = () => {
                    const remaining = Math.max(until - Date.now(), 0);

                    timer = setTimeout(remaining > limit ? rearm : () => {
                        waiter.aborted = true;
                        resolve(undefined);

                        if (++this._aborted > this._waiters.length / 2) {
                            this._waiters.filter((w) => !w.aborted);
                            this._aborted = 0;
                        }
                    }, Math.min(remaining, limit));
                };

                rearm();
            }
        });
    }
}

export class Signal<T> extends SignalBase<T, Waiter<T>> {
    constructor(initial?: T) {
        super(initial, new Deque<Waiter<T>>());
    }

    wait(): Promise<T>;
    wait(timeout?: number): Promise<T | undefined>;
    wait(timeout?: number): Promise<T | undefined> {
        return this._wait((w) => w, timeout);
    }
}

export class FairSignal<T> extends SignalBase<T, DRRData<Waiter<T>>> {
    constructor(initial?: T) {
        super(initial, new DRRQueue<Waiter<T>>());
    }

    wait(id: string): Promise<T>;
    wait(id: string, timeout?: number): Promise<T | undefined>;
    wait(id: string, timeout?: number): Promise<T | undefined> {
        return this._wait((w) => {
            if (typeof id !== 'string') {
                throw new TypeError(`Flow ID must be a string; got ${typeof id}`);
            }

            return ({ id, data: w, size: 1 })
        }, timeout);
    }
}

export class Condition {
    private _signal = new Signal<true>();

    notify(): boolean {
        return this._signal.notify(true);
    }

    notifyAll(): boolean {
        return this._signal.notifyAll(true);
    }

    wait(): Promise<true>;
    wait(timeout?: number): Promise<boolean>;
    wait(timeout?: number): Promise<boolean> {
        return this._signal.wait(timeout).then((value) => value !== undefined);
    }
}

export class FairCondition {
    private _signal = new FairSignal<true>();

    notify(): boolean {
        return this._signal.notify(true);
    }

    notifyAll(): boolean {
        return this._signal.notifyAll(true);
    }

    wait(id: string): Promise<true>;
    wait(id: string, timeout?: number): Promise<boolean>;
    wait(id: string, timeout?: number): Promise<boolean> {
        return this._signal.wait(id, timeout).then((value) => value !== undefined);
    }
}
