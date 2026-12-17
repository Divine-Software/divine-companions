import { type UntimedWaitOptions, type WaitOptions } from './condition.ts';
import { type DRRData } from './drr-queue.ts';
import { type BlockingQueue } from './private/queue.ts';
import { onSignalAborted, Symbol_asyncDispose, Symbol_dispose, throwIfAborted, waitOptions } from './private/utils.ts';
import { FairQueue, Queue } from './queue.ts';

/** @internal */
class SubscriberQueue<T, W> {
    static readonly UNSUBSCRIBED = Symbol('Subscription ended');
    static readonly TOPIC_CLOSED = Symbol('Topic closed');

    private _topicCloseReason: unknown;

    constructor(
        private _queue: BlockingQueue<T, W>,
        private _toValue: (data: W) => T,
        private _filter: (data: T) => boolean,
    ) {
    }

    matches(data: W): boolean {
        return this._filter(this._toValue(data));
    }

    push(data: W): number | null {
        try {
            return this._queue.isFull() ? null : this._queue.push(data);
        } catch (err) {
            if (err === SubscriberQueue.UNSUBSCRIBED) {
                return null;
            } else if (err === SubscriberQueue.TOPIC_CLOSED) {
                throw this._topicCloseReason;
            } else {
                throw err;
            }
        }
    }

    async pushOrWait(data: W, options?: number | WaitOptions): Promise<number | null | undefined> {
        try {
            return await this._queue.pushOrWait(data, options);
        } catch (err) {
            if (err === SubscriberQueue.UNSUBSCRIBED) {
                return null;
            } else if (err === SubscriberQueue.TOPIC_CLOSED) {
                throw this._topicCloseReason;
            } else {
                throw err;
            }
        }
    }

    shiftOrWait(options?: number | WaitOptions) {
        return this._queue.shiftOrWait(options);
    }

    retain(keep: (data: T) => boolean): number {
        return this._queue.retain(keep);
    }

    close(reason?: unknown): void {
        if (!this._queue.closed) {
            this._topicCloseReason = reason;
            this._queue.close(reason === undefined ? SubscriberQueue.UNSUBSCRIBED : SubscriberQueue.TOPIC_CLOSED);
        }
    }
}

/** @internal */
abstract class PubSubBase<T, W> {
    private _topic = new Set<SubscriberQueue<T, W>>();
    private _closed: unknown;

    /**
     * @param  _capacity     The maximum items buffered per subscriber. Defaults to `Number.MAX_SAFE_INTEGER`.
     * @throws {RangeError}  If the capacity is not a positive safe integer.
     */
    constructor(protected _capacity = Number.MAX_SAFE_INTEGER) {
        if (!Number.isSafeInteger(this._capacity) || this._capacity < 1) {
            throw new RangeError('Capacity must be a positive safe integer');
        }
    }

    /** Whether the topic is closed to publishing. Existing subscribers may still have messages to read. */
    get closed(): boolean {
        return this._closed !== undefined;
    }

    /** Throws the close reason if the topic has been closed. */
    throwIfClosed(): void {
        if (this.closed) {
            throw this._closed;
        }
    }

    /**
     * Stops publishing and rejects blocked publishers. Existing subscriptions finish normally after draining
     * their buffers. A subscription created after closure fails on its first read.
     *
     * @param reason  The close reason. Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException(`${this.constructor.name} is closed`, 'InvalidStateError')): void {
        if (this.closed) {
            return;
        }

        this._closed = reason;

        for (const queue of this._topic) {
            queue.close(reason);
        }
    }

    /** Closes the topic with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Publishes to matching subscribers without waiting, skipping any subscriber whose buffer is full.
     *
     * @param  data       The message, including its scheduling metadata for {@link FairPubSub}.
     * @throws {unknown}  The close reason, a subscriber filter error, or an item validation error.
     * @returns           The number of subscribers for which the message was enqueued.
     */
    publish(data: W): number {
        const queues = [...this._topic].filter((queue) => queue.matches(data));

        this.throwIfClosed();

        return queues.filter((queue) => queue.push(data) !== null).length;
    }

    /**
     * Publishes to matching subscribers, waiting for space in each subscriber's buffer if necessary.
     *
     * Subscribers that unsubscribe or time out before accepting the message are not counted. Delivery is not
     * atomic: a timeout, abort, or error does not retract messages already enqueued for other subscribers.
     *
     * @param  data       The message, including its scheduling metadata for {@link FairPubSub}.
     * @param  options    Milliseconds to wait for space, or options for timeout and cancellation.
     * @throws {unknown}  Rejects with the close reason, abort reason, filter error, or item validation error.
     * @returns           The number of subscribers for which the message was enqueued.
     */
    async publishOrWait(data: W, options?: number | WaitOptions): Promise<number> {
        const queues = [...this._topic].filter((queue) => queue.matches(data));

        this.throwIfClosed();
        throwIfAborted(waitOptions(options).signal);

        const result = await Promise.all(queues.map((queue) => queue.pushOrWait(data, options)));
        return result.filter((res) => res !== undefined && res !== null).length;
    }

    /**
     * Keeps only buffered messages for which `keep` returns `true`, across all active subscriptions.
     * Freeing buffer space can unblock publishers. Messages already delivered to subscribers cannot be recalled.
     *
     * @param  keep  Returns `true` to keep a message and `false` to remove it.
     * @returns      The total number of buffered deliveries removed across all subscriptions.
     */
    retain(keep: (data: T) => boolean): number {
        let removed = 0;

        for (const queue of this._topic) {
            removed += queue.retain(keep);
        }

        return removed;
    }

    /**
     * Subscribes immediately, before the first call to the iterator's `next()`.
     *
     * Exit a `for await` loop or call the iterator's `return()` to unsubscribe. Iteration rejects on cancellation
     * or if the topic was already closed when subscribing.
     *
     * @param  filter  A payload filter, or options containing an abort signal.
     * @returns        An async iterator over matching messages, or all messages when no filter is given.
     */
    subscribe(filter?: ((data: T) => boolean) | UntimedWaitOptions): AsyncGenerator<T, void>;
    /**
     * Subscribes immediately with a payload filter and no read timeout.
     *
     * @param  filter   Returns `true` to receive a message, or omit it to receive every message.
     * @param  options  An optional abort signal. Iteration rejects with its reason on cancellation.
     * @returns         An async iterator over matching messages.
     */
    subscribe(filter: ((data: T) => boolean) | undefined, options: UntimedWaitOptions): AsyncGenerator<T, void>;
    /**
     * Subscribes immediately to all messages with an optional timeout for each read.
     *
     * @param  options  Milliseconds to wait per read, or options for timeout and cancellation.
     * @returns         An async iterator that yields `undefined` on a read timeout without ending the subscription.
     */
    subscribe(options: number | WaitOptions | undefined): AsyncGenerator<T | undefined, void>;
    /**
     * Subscribes immediately with a payload filter and an optional timeout for each read.
     *
     * @param  filter   Returns `true` to receive a message, or pass `undefined` to receive every message.
     * @param  timeout  Milliseconds to wait per read, or options for timeout and cancellation.
     * @returns         An async iterator that yields `undefined` on a read timeout without ending the subscription.
     */
    subscribe(filter: ((data: T) => boolean) | undefined, timeout: number | WaitOptions | undefined): AsyncGenerator<T | undefined, void>;
    subscribe(filter?: ((data: T) => boolean) | number | WaitOptions, timeout?: number | WaitOptions): AsyncGenerator<T | undefined, void> {
        if (typeof filter === 'number' || (typeof filter === 'object' && filter !== null)) {
            timeout = filter;
            filter  = undefined;
        }

        if (filter === undefined) {
            filter = () => true;
        }

        const queue = this._createQueue(filter);

        // Splitting this function ensures the topic queue is present even before AsyncGenerator.next() is called
        this._topic.add(queue);

        const gen = this._subscribe(queue, timeout);

        if (typeof gen[Symbol_asyncDispose] !== 'function') {
            gen[Symbol_asyncDispose] = async () => {
                await gen.return();
            };
        }

        gen.next(); // Start
        return gen;
    }

    private async* _subscribe(queue: SubscriberQueue<T, W>, options: number | WaitOptions | undefined) {
        const closed = this.closed;
        const signal = waitOptions(options).signal;
        const remove = onSignalAborted(() => { aborted = !this.closed; }, signal);
        let  aborted = !!signal?.aborted;

        try {
            yield undefined; // Start

            if (closed) {
                this.throwIfClosed();
            }

            while (true) {
                if (aborted) {
                    throw signal!.reason;
                } else {
                    // If signal.aborted is true here, the topic closed before signal aborted (so queue is already closed
                    // and won't block). Omit signal so shiftOrWait() drains buffered items and finishes via TOPIC_CLOSED.
                    yield await queue.shiftOrWait({ ...waitOptions(options), signal: !signal?.aborted ? signal : undefined });
                }
            }
        } catch (err) {
            if (err !== SubscriberQueue.TOPIC_CLOSED) {
                throw err;
            }
        } finally {
            this._topic.delete(queue);
            queue.close();
            remove?.();
        }
    }

    /** The number of registered subscriptions, including any still draining after closure. */
    get subscribers(): number {
        return this._topic.size;
    }

    protected abstract _createQueue(filter: (value: T) => boolean): SubscriberQueue<T, W>;
}

/**
 * Broadcasts messages to independent FIFO buffers, one per subscriber.
 *
 * Subscribers only receive messages published after they subscribe. Capacity applies to each subscription, not
 * to the topic as a whole. Use `publishOrWait` to apply backpressure instead of skipping full buffers.
 *
 * @template T  The type of the published messages. Messages cannot be `undefined`.
 *
 * @example
 * ```ts
 * import { PubSub } from '@divine/synchronization';
 *
 * const events = new PubSub<string>(16);
 * const alerts = events.subscribe((event) => event.startsWith('alert:'));
 * events.publish('alert: ready');
 * events.close();
 *
 * for await (const alert of alerts) {
 *     console.log(alert); // alert: ready
 * }
 * ```
 */
export class PubSub<T> extends PubSubBase<T, T> {
    protected override _createQueue(filter: (value: T) => boolean): SubscriberQueue<T, T> {
        return new SubscriberQueue(new Queue<T>(this._capacity), (data) => data, filter);
    }
}

/**
 * Like {@link PubSub}, but schedules messages by flow within each subscriber's buffer using deficit round robin.
 *
 * Publishers supply {@link DRRData}; subscriber filters and iterators see only the payload. Messages within a
 * flow keep their order, and capacity counts messages across all flows in each subscription.
 *
 * @template T  The type of the published payloads. Payloads cannot be `undefined`.
 * @template F  The type of the flow IDs. Defaults to `string`.
 *
 * @example
 * ```ts
 * import { FairPubSub } from '@divine/synchronization';
 *
 * const events = new FairPubSub<string>(16);
 * const stream = events.subscribe();
 * events.publish({ id: 'a', data: 'a1', size: 1 });
 * events.publish({ id: 'a', data: 'a2', size: 1 });
 * events.publish({ id: 'b', data: 'b1', size: 1 });
 * events.close();
 *
 * for await (const event of stream) {
 *     console.log(event); // a1, b1, a2
 * }
 * ```
 *
 * @see M. Shreedhar and George Varghese,
 *      [Efficient Fair Queuing Using Deficit Round-Robin](http://www.ecs.umass.edu/ece/wolf/courses/ECE697J/papers/DRR.pdf).
 */
export class FairPubSub<T, F = string> extends PubSubBase<T, DRRData<T, F>> {
    protected override _createQueue(filter: (value: T) => boolean): SubscriberQueue<T, DRRData<T, F>> {
        return new SubscriberQueue(new FairQueue<T, F>(this._capacity), (data) => data.data, filter);
    }
}
