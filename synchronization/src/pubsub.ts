import { type DRRData } from './drr-queue';
import { type UntimedWaitOptions, type WaitOptions } from './condition';
import { Symbol_dispose } from './private/disposable';
import { type BlockingQueue } from './private/queue';
import { waitOptions } from './private/options';
import { FairQueue, Queue } from './queue';

class SubscriberQueue<T, W> {
    private static _unsubscribeReason = new Error('Subscription ended');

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
            if (err === SubscriberQueue._unsubscribeReason) {
                return null;
            } else {
                throw err;
            }
        }
    }

    async pushOrWait(data: W, options?: number | WaitOptions): Promise<number | null | undefined> {
        try {
            return await this._queue.pushOrWait(data, options);
        } catch (err) {
            if (err === SubscriberQueue._unsubscribeReason) {
                return null;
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

    close(reason: unknown = SubscriberQueue._unsubscribeReason): void {
        this._queue.close(reason);
    }
}

abstract class PubSubBase<T, W> {
    private _topic = new Set<SubscriberQueue<T, W>>();
    private _closed: unknown;

    constructor(protected _capacity = Number.MAX_SAFE_INTEGER) {
        if (!Number.isSafeInteger(this._capacity) || this._capacity < 1) {
            throw new RangeError('Capacity must be a positive safe integer');
        }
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

        for (const queue of this._topic) {
            queue.close(reason);
        }
    }

    [Symbol_dispose](): void {
        this.close();
    }

    publish(data: W): number {
        const queues = [...this._topic].filter((queue) => queue.matches(data));

        this.throwIfClosed();

        return queues.filter((queue) => queue.push(data) !== null).length;
    }

    async publishOrWait(data: W, options?: number | WaitOptions): Promise<number> {
        const queues = [...this._topic].filter((queue) => queue.matches(data));

        this.throwIfClosed();
        waitOptions(options).signal?.throwIfAborted();

        const result = await Promise.all(queues.map((queue) => queue.pushOrWait(data, options)));
        return result.filter((res) => res !== undefined && res !== null).length;
    }

    /**
     * Keeps only buffered messages for which `keep` returns `true`, across all active subscriptions.
     * Messages already delivered to subscribers cannot be recalled.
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

    subscribe(filter?: ((data: T) => boolean) | UntimedWaitOptions): AsyncGenerator<T, void>;
    subscribe(filter: ((data: T) => boolean) | undefined, options: UntimedWaitOptions): AsyncGenerator<T, void>;
    subscribe(options: number | WaitOptions | undefined): AsyncGenerator<T | undefined, void>;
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
        gen.next(); // Start
        return gen;
    }

    private async* _subscribe(queue: SubscriberQueue<T, W>, options: number | WaitOptions | undefined) {
        const closed  = this.closed;
        const signal  = waitOptions(options).signal;
        const onAbort = () => { signalled = !this.closed; };
        let signalled = signal?.aborted ?? false;

        try {
            signal?.addEventListener('abort', onAbort, { once: true });

            yield undefined; // Start

            if (closed) {
                this.throwIfClosed();
            }

            while (true) {
                yield await queue.shiftOrWait(options);
            }
        } catch (err) {
            if (closed || signalled || !this.closed || !Object.is(err, this._closed)) {
                throw err;
            }
        } finally {
            this._topic.delete(queue);
            queue.close();
            signal?.removeEventListener('abort', onAbort);
        }
    }

    get subscribers(): number {
        return this._topic.size;
    }

    protected abstract _createQueue(filter: (value: T) => boolean): SubscriberQueue<T, W>;
}

export class PubSub<T> extends PubSubBase<T, T> {
    protected override _createQueue(filter: (value: T) => boolean): SubscriberQueue<T, T> {
        return new SubscriberQueue(new Queue<T>(this._capacity), (data) => data, filter);
    }
}

export class FairPubSub<T> extends PubSubBase<T, DRRData<T>> {
    protected override _createQueue(filter: (value: T) => boolean): SubscriberQueue<T, DRRData<T>> {
        return new SubscriberQueue(new FairQueue<T>(this._capacity), (data) => data.data, filter);
    }
}
