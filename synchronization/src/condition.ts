import { type DRRData, DRRQueue } from './drr-queue';
import { Symbol_dispose } from './private/disposable';
import { waitOptions } from './private/options';
import { Deque, type NonBlockingQueue } from './private/queue';

export interface WaitOptions {
    /** Give up after this many milliseconds, resolving to `undefined`/`false` instead of a value. */
    timeout?: number | undefined;

    /** Give up when this signal is aborted, rejecting with the signal's reason. */
    signal?: AbortSignal | undefined;
}

export interface UntimedWaitOptions extends WaitOptions {
    timeout?: undefined;
}

interface Waiter<T> {
    callback: (value: T) => void;
    fail:     (error: unknown) => void;
    aborted:  boolean;
}

abstract class SignalBase<T, W> {
    private _aborted = 0;
    private _closed: unknown | undefined;

    constructor(private _value: T | undefined, private _waiters: NonBlockingQueue<Waiter<T>, W>) {}

    get value(): T | undefined {
        return this._value;
    }

    get closed(): boolean {
        return this._closed !== undefined;
    }

    throwIfClosed(): void {
        if (this.closed) {
            throw this._closed;
        }
    }

    close(reason: unknown = new DOMException(`${this.constructor.name} is closed`, 'InvalidStateError')): void {
        if (this.closed) {
            return;
        }

        this._closed = reason;

        for (let waiter = this._waiters.shift(); waiter; waiter = this._waiters.shift()) {
            if (!waiter.aborted) {
                waiter.fail(reason);
            }
        }

        this._aborted = 0;
    }

    [Symbol_dispose](): void {
        this.close();
    }

    notify(value: T): boolean {
        if (value === undefined) {
            throw new TypeError(`Signal cannot send 'undefined'`);
        } else if (this.closed) {
            return false;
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

    protected _wait(makeQueueData: (waiter: Waiter<T>) => W, options: number | WaitOptions | undefined): Promise<T | undefined> {
        const { timeout, signal } = waitOptions(options);

        return new Promise<T | undefined>((resolve, reject) => {
            this.throwIfClosed();
            signal?.throwIfAborted();

            let timer: ReturnType<typeof setTimeout> | undefined;

            const settle = () => {
                clearTimeout(timer);
                signal?.removeEventListener('abort', onAbort);
            };

            const giveUp = () => {
                settle();
                waiter.aborted = true;

                if (++this._aborted > this._waiters.length / 2) {
                    this._waiters.retain((w) => !w.aborted);
                    this._aborted = 0;
                }
            };

            const onAbort = () => {
                giveUp();
                reject(signal!.reason);
            };

            const waiter: Waiter<T> = {
                callback: (value: T) => {
                    settle();
                    resolve(value);
                },

                fail: (error: unknown) => {
                    settle();
                    reject(error);
                },

                aborted: false,
            };

            this._waiters.push(makeQueueData(waiter));
            signal?.addEventListener('abort', onAbort);

            if (timeout !== undefined) {
                const limit = 2 ** 31 - 1;
                const until = performance.now() + timeout;
                const rearm = () => {
                    timer = setTimeout(() => {
                        if (until > performance.now()) {
                            rearm();
                        } else {
                            giveUp();
                            resolve(undefined);
                        }
                    }, Math.min(Math.max(Math.ceil(until - performance.now()), 0), limit));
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

    wait(options?: UntimedWaitOptions): Promise<T>;
    wait(timeout: number | WaitOptions | undefined): Promise<T | undefined>;
    wait(timeout?: number | WaitOptions): Promise<T | undefined> {
        return this._wait((w) => w, timeout);
    }
}

export class FairSignal<T> extends SignalBase<T, DRRData<Waiter<T>>> {
    constructor(initial?: T) {
        super(initial, new DRRQueue<Waiter<T>>());
    }

    wait(id: string, options?: UntimedWaitOptions): Promise<T>;
    wait(id: string, timeout: number | WaitOptions | undefined): Promise<T | undefined>;
    wait(id: string, timeout?: number | WaitOptions): Promise<T | undefined> {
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

    get closed(): boolean {
        return this._signal.closed;
    }

    throwIfClosed(): void {
        this._signal.throwIfClosed();
    }

    close(reason: unknown = new DOMException('Condition is closed', 'InvalidStateError')): void {
        this._signal.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    notify(): boolean {
        return this._signal.notify(true);
    }

    notifyAll(): boolean {
        return this._signal.notifyAll(true);
    }

    wait(options?: UntimedWaitOptions): Promise<true>;
    wait(timeout: number | WaitOptions | undefined): Promise<boolean>;
    wait(timeout?: number | WaitOptions): Promise<boolean> {
        return this._signal.wait(timeout).then((value) => value !== undefined);
    }
}

export class FairCondition {
    private _signal = new FairSignal<true>();

    get closed(): boolean {
        return this._signal.closed;
    }

    throwIfClosed(): void {
        this._signal.throwIfClosed();
    }

    close(reason: unknown = new DOMException('FairCondition is closed', 'InvalidStateError')): void {
        this._signal.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    notify(): boolean {
        return this._signal.notify(true);
    }

    notifyAll(): boolean {
        return this._signal.notifyAll(true);
    }

    wait(id: string, options?: UntimedWaitOptions): Promise<true>;
    wait(id: string, timeout: number | WaitOptions | undefined): Promise<boolean>;
    wait(id: string, timeout?: number | WaitOptions): Promise<boolean> {
        return this._signal.wait(id, timeout).then((value) => value !== undefined);
    }
}
