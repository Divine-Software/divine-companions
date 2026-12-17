import { getOrInsert } from './private/utils.ts';
import { Deque, type NonBlockingQueue } from './private/queue.ts';

/** @internal */
class Flow<T, F> {
    queue   = new Deque<{ data: T, size: number}>();
    deficit = 0;

    constructor(readonly id: F) {}
}

/**
 * A payload and its deficit round-robin scheduling metadata.
 *
 * @template T  The payload type.
 * @template F  The flow ID type. Defaults to `string`.
 */
export interface DRRData<T, F = string> {
    /** The flow ID. Items in the same flow are consumed in arrival order. */
    id:   F;
    /** The payload returned by readers. Cannot be `undefined`. */
    data: T;
    /** The positive finite cost of the item, in the same units as the scheduling quantum. */
    size: number;
}

/**
 * A non-blocking deficit round-robin queue.
 *
 * Active flows receive a fixed quantum on each turn and use it to pay for items in arrival order. Unused credit
 * carries over while a flow remains active, so items larger than the quantum are still served.
 *
 * @template T  The type of the queued payloads.
 * @template F  The type of the flow IDs. Defaults to `string`.
 *
 * @example
 * ```ts
 * import { DRRQueue } from '@divine/synchronization';
 *
 * const queue = new DRRQueue<string>(2);
 * queue.push({ id: 'a', data: 'large', size: 3 });
 * queue.push({ id: 'b', data: 'small', size: 1 });
 * console.log(queue.shift(), queue.shift()); // small large
 * ```
 *
 * @see M. Shreedhar and George Varghese,
 *      [Efficient Fair Queuing Using Deficit Round-Robin](http://www.ecs.umass.edu/ece/wolf/courses/ECE697J/papers/DRR.pdf).
 */
export class DRRQueue<T, F = string> implements NonBlockingQueue<T, DRRData<T, F>> {
    private _activeFlow:  Flow<T, F> | undefined;
    private _activeList:  Deque<Flow<T, F>>;
    private _quantumSize: number;
    private _length:      number;
    private _flows:       Map<F, Flow<T, F>>;

    /**
     * @param  quantumSize   Credit added to a flow's deficit on each turn. Defaults to `1`.
     * @throws {RangeError}  If the quantum is not a positive finite number.
     */
    constructor(quantumSize?: number) {
        this._activeFlow  = undefined;
        this._activeList  = new Deque();
        this._quantumSize = quantumSize !== undefined ? quantumSize : 1;
        this._length      = 0;
        this._flows       = new Map();

        if (!Number.isFinite(this._quantumSize) || this._quantumSize <= 0) {
            throw new RangeError('Quantum size must be a positive finite number');
        }
    }

    /** The total number of buffered items across all flows. */
    get length(): number {
        return this._length;
    }

    /**
     * Adds an item to the tail of its flow.
     *
     * @param  _data         The payload and its scheduling metadata.
     * @throws {TypeError}   If the payload is `undefined`.
     * @throws {RangeError}  If the item size is not a positive finite number.
     * @returns              The new total number of buffered items.
     */
    push(_data: DRRData<T, F>): number {
        const { id, data, size } = _data;

        if (data === undefined) {
            throw new TypeError(`Queue cannot contain 'undefined' elements`);
        } else if (typeof size !== 'number' || !isFinite(size) || size <= 0) {
            throw new RangeError(`The size must be a positive finite number`);
        }

        const flow  = getOrInsert(this._flows, id, () => new Flow(id));
        const count = flow.queue.push({ data: data, size: size });

        // If the flow is transitioning from 'no data' to 'some data' then push the flow into the active list
        if (count === 1 && this._activeFlow !== flow) {
            this._activeList.push(flow);
        }

        return ++this._length;
    }

    /**
     * Removes the next scheduled item and returns its payload, or `undefined` if the queue is empty.
     *
     * @param  accept  Optional predicate; items for which it returns `false` are discarded without charging the flow's deficit.
     * @returns        The next accepted item's payload, or `undefined` if no accepted item remains.
     */
    shift(accept?: (data: T) => boolean): T | undefined {
        let result = this._activeFlow && this._processActiveFlow(accept);

        while (result === undefined && !this._activeList.isEmpty()) {
            this._activeFlow = this._activeList.shift()!;
            this._activeFlow.deficit += this._quantumSize;
            result = this._processActiveFlow(accept);
        }

        return result;
    }

    /**
     * Keeps only the queued items for which `keep` returns `true`, preserving their order within each flow. Flows
     * left empty are removed and rejoin the round when they get new items. If `keep` throws, the queue is unchanged.
     *
     * @param  keep  Returns `true` to keep an item and `false` to remove it.
     * @returns      The number of removed items.
     */
    retain(keep: (data: T) => boolean): number {
        const length = this._length;

        // Evaluate the predicate for every flow before mutating anything
        const kept = [...this._flows.values()].map((flow) =>
            [flow, flow.queue.toArray().filter((item) => keep(item.data))] as const);

        for (const [flow, items] of kept) {
            this._length -= flow.queue.length - items.length;
            flow.queue.clear();
            items.forEach((item) => flow.queue.push(item));
            this._deactivateIfEmpty(flow);
        }

        this._activeList.retain((flow) => !flow.queue.isEmpty());

        return length - this._length;
    }

    private _deactivateIfEmpty(flow: Flow<T, F>): void {
        if (flow.queue.isEmpty()) {
            this._flows.delete(flow.id);

            if (this._activeFlow === flow) {
                this._activeFlow = undefined;
            }
        }
    }

    private _processActiveFlow(accept?: (data: T) => boolean): T | undefined {
        const activeFlow  = this._activeFlow!;
        const activeQueue = activeFlow.queue;

        while (!activeQueue.isEmpty()) {
            const next = activeQueue.peekFront()!;

            if (accept && !accept(next.data)) {
                activeQueue.shift();
                --this._length;
                continue;
            }

            if (next.size <= activeFlow.deficit) {
                activeFlow.deficit -= next.size;
                activeQueue.shift();
                --this._length;
                this._deactivateIfEmpty(activeFlow);

                return next.data;
            } else {
                this._activeList.push(activeFlow);
                return (this._activeFlow = undefined);
            }
        }

        this._deactivateIfEmpty(activeFlow);
        return (this._activeFlow = undefined);
    }
}
