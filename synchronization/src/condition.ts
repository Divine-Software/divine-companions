import { type DRRData, DRRQueue } from './drr-queue.ts';
import { Deque, type NonBlockingQueue } from './private/queue.ts';
import { now, onAborted, Symbol_dispose, throwIfAborted, waitOptions } from './private/utils.ts';

/** Options for a wait that can time out, be cancelled, or both. */
export interface WaitOptions {
    /** Maximum wait in milliseconds. The waiting method documents its timeout result. */
    timeout?: number | undefined;

    /** Give up when this signal is aborted, rejecting with the signal's reason. */
    signal?: AbortSignal | undefined;

    /** Whether to also observe the current {@link Fiber}'s abort signal. Defaults to `true`. */
    fiberSignal?: boolean | undefined;
}

/** Options for a cancellable wait with no timeout. */
export interface UntimedWaitOptions extends WaitOptions {
    /** Omit the timeout to wait indefinitely unless notified, cancelled, or closed. */
    timeout?: undefined;
}

/** @internal */
interface Waiter<T> {
    callback: (value: T) => void;
    fail:     (error: unknown) => void;
    aborted:  boolean;
}

/** @internal */
abstract class SignalBase<T, W> {
    private _aborted = 0;
    private _closed: unknown | undefined;

    constructor(private _value: T | undefined, private _waiters: NonBlockingQueue<Waiter<T>, W>) {}

    /** The latest value sent, or the initial value before the first notification. */
    get value(): T | undefined {
        return this._value;
    }

    /** Whether the signal has been closed. */
    get closed(): boolean {
        return this._closed !== undefined;
    }

    /** @internal */
    get _waiterCount(): number {
        return this._waiters.length - this._aborted;
    }

    /** Throws the close reason if the signal has been closed. */
    throwIfClosed(): void {
        if (this.closed) {
            throw this._closed;
        }
    }

    /**
     * Rejects pending and future waits without changing `value`.
     *
     * @param reason  The rejection reason. Defaults to an `InvalidStateError` DOM exception.
     */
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

    /** Closes the signal with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Stores a value and delivers it to one pending waiter, if any. Does nothing if closed.
     *
     * @param  value        The value to store and deliver.
     * @throws {TypeError}  If `value` is `undefined`, even if the signal is closed.
     * @returns             Whether a waiter received the value.
     */
    notify(value: T): boolean {
        if (value === undefined) {
            throw new TypeError(`Signal cannot send 'undefined'`);
        } else if (this.closed) {
            return false;
        }

        this._value = value;

        const waiter = this._aborted > 0
            ? this._waiters.shift((w) => {
                if (w.aborted) {
                    --this._aborted;
                    return false;
                } else {
                    return true;
                }
            })
            : this._waiters.shift();

        if (waiter) {
            waiter.callback(value);
            return true;
        }

        return false;
    }

    /**
     * Stores a value and delivers it to all pending waiters. Does nothing if closed.
     *
     * @param  value        The value to store and deliver.
     * @throws {TypeError}  If `value` is `undefined`, even if the signal is closed.
     * @returns             Whether any waiter received the value.
     */
    notifyAll(value: T): boolean {
        let rc = false;

        while (this.notify(value)) {
            rc = true;
        }

        return rc;
    }

    protected _wait(makeQueueData: (waiter: Waiter<T>) => W, options: number | WaitOptions | undefined): Promise<T | undefined> {
        const opts = waitOptions(options);
        const { timeout } = opts;

        return new Promise<T | undefined>((resolve, reject) => {
            this.throwIfClosed();
            throwIfAborted(opts);

            let timer: ReturnType<typeof setTimeout> | undefined;

            const settle = () => {
                clearTimeout(timer);
                removeAbortListener?.();
            };

            const giveUp = () => {
                settle();
                waiter.aborted = true;

                if (++this._aborted > this._waiters.length / 2) {
                    this._waiters.retain((w) => !w.aborted);
                    this._aborted = 0;
                }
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

            const removeAbortListener = onAborted(opts, (reason) => {
                giveUp();
                reject(reason);
            });

            if (timeout !== undefined) {
                const limit = 2 ** 31 - 1;
                const until = now() + timeout;
                const rearm = () => {
                    timer = setTimeout(() => {
                        if (until > now()) {
                            rearm();
                        } else {
                            giveUp();
                            resolve(undefined);
                        }
                    }, Math.min(Math.max(Math.ceil(until - now()), 0), limit));
                };

                rearm();
            }
        });
    }
}

/**
 * Sends values to asynchronous waiters in arrival order and exposes the latest value separately.
 *
 * A wait only observes future notifications. A value sent with no waiters updates {@link Signal.value | value}
 * but is not queued for a later wait.
 *
 * @template T  The type of the values sent. A notification cannot send `undefined`.
 *
 * @example
 * ```ts
 * import { Signal } from '@divine/synchronization';
 *
 * const status = new Signal('starting');
 * const next = status.wait();
 * status.notifyAll('ready');
 * console.log(await next, status.value); // ready ready
 * ```
 */
export class Signal<T> extends SignalBase<T, Waiter<T>> {
    /** @param initial  The value exposed before the first notification, if any. */
    constructor(initial?: T) {
        super(initial, new Deque<Waiter<T>>());
    }

    /**
     * Waits for a future notification without a timeout.
     *
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           The value sent by the notification.
     */
    wait(options?: UntimedWaitOptions): Promise<T>;
    /**
     * Waits for a future notification, with an optional timeout.
     *
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           The value sent by the notification, or `undefined` on timeout.
     */
    wait(timeout: number | WaitOptions | undefined): Promise<T | undefined>;
    wait(timeout?: number | WaitOptions): Promise<T | undefined> {
        return this._wait((w) => w, timeout);
    }
}

/**
 * Like {@link Signal}, but selects pending waiters round-robin across active flows, in arrival order within a flow.
 *
 * @template T  The type of the values sent. A notification cannot send `undefined`.
 * @template F  The type of the flow IDs. Defaults to `string`.
 *
 * @example
 * ```ts
 * import { FairSignal } from '@divine/synchronization';
 *
 * const jobs = new FairSignal<string>();
 * const a1 = jobs.wait('a');
 * const a2 = jobs.wait('a');
 * const b1 = jobs.wait('b');
 *
 * jobs.notify('first');
 * jobs.notify('second');
 * jobs.notify('third');
 * console.log(await a1, await b1, await a2); // first second third
 * ```
 */
export class FairSignal<T, F = string> extends SignalBase<T, DRRData<Waiter<T>, F>> {
    /** @param initial  The value exposed before the first notification, if any. */
    constructor(initial?: T) {
        super(initial, new DRRQueue<Waiter<T>, F>());
    }

    /**
     * Waits for a future notification without a timeout.
     *
     * @param  id         The flow ID used to schedule this waiter.
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           The value sent by the notification.
     */
    wait(id: F, options?: UntimedWaitOptions): Promise<T>;
    /**
     * Waits for a future notification, with an optional timeout.
     *
     * @param  id         The flow ID used to schedule this waiter.
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           The value sent by the notification, or `undefined` on timeout.
     */
    wait(id: F, timeout: number | WaitOptions | undefined): Promise<T | undefined>;
    wait(id: F, timeout?: number | WaitOptions): Promise<T | undefined> {
        return this._wait((w) => ({ id, data: w, size: 1 }), timeout);
    }
}

/**
 * Wakes asynchronous waiters in arrival order without sending a value.
 *
 * Notifications are not saved for future waits. Keep the state being observed separately and recheck it after
 * each wakeup; a notification does not reserve the state or any associated resource.
 *
 * @example
 * ```ts
 * import { Condition } from '@divine/synchronization';
 *
 * const changed = new Condition();
 * let ready = false;
 *
 * async function waitUntilReady(): Promise<void> {
 *     while (!ready) {
 *         await changed.wait();
 *     }
 * }
 *
 * const pending = waitUntilReady();
 * ready = true;
 * changed.notifyAll();
 * await pending;
 * ```
 */
export class Condition {
    private _signal = new Signal<true>();

    /** Whether the condition has been closed. */
    get closed(): boolean {
        return this._signal.closed;
    }

    /** @internal */
    get _waiterCount(): number {
        return this._signal._waiterCount;
    }

    /** Throws the close reason if the condition has been closed. */
    throwIfClosed(): void {
        this._signal.throwIfClosed();
    }

    /**
     * Rejects pending and future waits.
     *
     * @param reason  The rejection reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException('Condition is closed', 'InvalidStateError')): void {
        this._signal.close(reason);
    }

    /** Closes the condition with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /** Wakes one pending waiter. Returns `false` if there are no waiters or the condition is closed. */
    notify(): boolean {
        return this._signal.notify(true);
    }

    /** Wakes all pending waiters. Returns whether any waiter was woken. */
    notifyAll(): boolean {
        return this._signal.notifyAll(true);
    }

    /**
     * Waits for a future notification without a timeout.
     *
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` when notified.
     */
    wait(options?: UntimedWaitOptions): Promise<true>;
    /**
     * Waits for a future notification, with an optional timeout.
     *
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` when notified, or `false` on timeout.
     */
    wait(timeout: number | WaitOptions | undefined): Promise<boolean>;
    wait(timeout?: number | WaitOptions): Promise<boolean> {
        return this._signal.wait(timeout).then((value) => value !== undefined);
    }
}

/**
 * Like {@link Condition}, but selects pending waiters round-robin across active flows, in arrival order within a flow.
 *
 * @template F  The type of the flow IDs. Defaults to `string`.
 *
 * @example
 * ```ts
 * import { FairCondition } from '@divine/synchronization';
 *
 * const changed = new FairCondition();
 * const woken: string[] = [];
 * const waiters = [
 *     changed.wait('a').then(() => woken.push('a1')),
 *     changed.wait('a').then(() => woken.push('a2')),
 *     changed.wait('b').then(() => woken.push('b1')),
 * ];
 *
 * changed.notifyAll();
 * await Promise.all(waiters);
 * console.log(woken); // ['a1', 'b1', 'a2']: flow b is not stuck behind flow a
 * ```
 */
export class FairCondition<F = string> {
    private _signal = new FairSignal<true, F>();

    /** Whether the condition has been closed. */
    get closed(): boolean {
        return this._signal.closed;
    }

    /** @internal */
    get _waiterCount(): number {
        return this._signal._waiterCount;
    }

    /** Throws the close reason if the condition has been closed. */
    throwIfClosed(): void {
        this._signal.throwIfClosed();
    }

    /**
     * Rejects pending and future waits.
     *
     * @param reason  The rejection reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException('FairCondition is closed', 'InvalidStateError')): void {
        this._signal.close(reason);
    }

    /** Closes the condition with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /** Wakes one pending waiter. Returns `false` if there are no waiters or the condition is closed. */
    notify(): boolean {
        return this._signal.notify(true);
    }

    /** Wakes all pending waiters. Returns whether any waiter was woken. */
    notifyAll(): boolean {
        return this._signal.notifyAll(true);
    }

    /**
     * Waits for a future notification without a timeout.
     *
     * @param  id         The flow ID used to schedule this waiter.
     * @param  options    An optional abort signal.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` when notified.
     */
    wait(id: F, options?: UntimedWaitOptions): Promise<true>;
    /**
     * Waits for a future notification, with an optional timeout.
     *
     * @param  id         The flow ID used to schedule this waiter.
     * @param  timeout    Milliseconds to wait, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason or the abort reason.
     * @returns           `true` when notified, or `false` on timeout.
     */
    wait(id: F, timeout: number | WaitOptions | undefined): Promise<boolean>;
    wait(id: F, timeout?: number | WaitOptions): Promise<boolean> {
        return this._signal.wait(id, timeout).then((value) => value !== undefined);
    }
}
