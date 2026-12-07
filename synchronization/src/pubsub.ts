import { BlockingQueue, DRRData, FairQueue, Queue } from './queue';

class FilteredQueue<T, W> {
    constructor(private _queue: BlockingQueue<T, W>, private _filter: (data: W) => boolean) {
    }

    push(data: W) {
        if (!this._filter(data)) {
            return null;
        }

        try {
            return this._queue.push(data);
        } catch (err) {
            if (err instanceof RangeError) {
                return null;
            } else {
                throw err;
            }
        }
    }

    async pushOrWait(data: W, timeout?: number) {
        if (!this._filter(data)) {
            return null;
        }

        try {
            return await this._queue.pushOrWait(data, timeout);
        } catch (err) {
            if (err instanceof DOMException && err.name === 'InvalidStateError') {
                return null;
            } else {
                throw err;
            }
        }
    }

    async shiftOrWait(timeout?: number) {
        return this._queue.shiftOrWait(timeout);
    }

    close(): void {
        this._queue.close();
    }
}

abstract class PubSubBase<T, W> {
    private _topic = new Set<FilteredQueue<T, W>>();

    constructor(protected _capacity = Number.MAX_SAFE_INTEGER) {
        if (!Number.isInteger(this._capacity) || this._capacity < 1) {
            throw new RangeError('Capacity must be a positive integer');
        }
    }

    publish(data: W): number {
        let result = 0;

        for (const queue of this._topic) {
            if (queue.push(data) !== null) {
                ++result;
            }
        }

        return result;
    }

    async publishOrWait(data: W, timeout?: number): Promise<number> {
        const result = await Promise.all([...this._topic].map((queue) => queue.pushOrWait(data, timeout)));

        return result.filter((res) => res !== undefined && res !== null).length;
    }

    subscribe(filter?: (data: T) => boolean): AsyncGenerator<T, void>;
    subscribe(filter?: (data: T) => boolean, timeout?: number): AsyncGenerator<T | undefined, void>;
    subscribe(timeout?: number): AsyncGenerator<T | undefined, void>;
    subscribe(filter?: ((data: T) => boolean) | number, timeout?: number): AsyncGenerator<T | undefined, void> {
        if (typeof filter === 'number') {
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

    private async* _subscribe(queue: FilteredQueue<T, W>, timeout: number | undefined) {
        try {
            yield undefined; // Start

            while (true) {
                yield await queue.shiftOrWait(timeout);
            }
        } finally {
            this._topic.delete(queue);
            queue.close();
        }
    }

    get subscribers(): number {
        return this._topic.size;
    }

    protected abstract _createQueue(filter: (value: T) => boolean): FilteredQueue<T, W>;
}

export class PubSub<T> extends PubSubBase<T, T> {
    protected override _createQueue(filter: (value: T) => boolean): FilteredQueue<T, T> {
        return new FilteredQueue(new Queue<T>(this._capacity), filter);
    }
}

export class FairPubSub<T> extends PubSubBase<T, DRRData<T>> {
    protected override _createQueue(filter: (value: T) => boolean): FilteredQueue<T, DRRData<T>> {
        return new FilteredQueue(new FairQueue<T>(this._capacity), (data: DRRData<T>) => filter(data.data));
    }
}
