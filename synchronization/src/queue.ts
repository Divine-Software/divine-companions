import { Condition, FairCondition, type UntimedWaitOptions, type WaitOptions } from './condition.ts';
import { type DRRData, DRRQueue } from './drr-queue.ts';
import { BlockingQueue, Deque } from './private/queue.ts';

/**
 * Options for {@link Queue.shiftOrWait} and {@link FairQueue.shiftOrWait} that can time out, be cancelled, or filter
 * items.
 *
 * @template T  The type of the queued items.
 */
export interface ShiftOptions<T> extends WaitOptions {
    /** Optional predicate; items for which it returns `false` are discarded without charging flow deficit. */
    accept?: ((data: T) => boolean) | undefined;
}

/**
 * Options for a cancellable, optionally filtered wait on {@link Queue.shiftOrWait} or {@link FairQueue.shiftOrWait}
 * with no timeout.
 *
 * @template T  The type of the queued items.
 */
export interface UntimedShiftOptions<T> extends UntimedWaitOptions, ShiftOptions<T> {
    /** Omit the timeout to wait indefinitely unless an accepted item arrives, cancelled, or closed. */
    timeout?: undefined;
}

/**
 * A first-in, first-out queue with optional capacity and asynchronous reads and writes.
 *
 * Use `pushOrWait` to apply backpressure when the queue is full, and `shiftOrWait` to wait for an item.
 * Closing the queue stops writes but leaves buffered items available to readers.
 *
 * @template T  The type of the queued items. Items cannot be `undefined`.
 *
 * @example
 * ```ts
 * import { Queue } from '@divine/synchronization';
 *
 * const queue = new Queue<string>(1);
 * queue.push('first');
 * const pending = queue.pushOrWait('second');
 * console.log(queue.shift()); // first
 * await pending;
 * console.log(await queue.shiftOrWait()); // second
 * ```
 */
export class Queue<T> extends BlockingQueue<T, T> {
    private _writeCondition = new Condition();

    /**
     * @param  capacity      The maximum number of buffered items. Defaults to `Number.MAX_SAFE_INTEGER`.
     * @throws {RangeError}  If the capacity is not a positive safe integer.
     */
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

/**
 * A queue, optionally bounded, that schedules items by flow using deficit round robin.
 *
 * Writers supply {@link DRRData} with a flow ID and item size. Readers receive only the payload. Items keep
 * their order within a flow; capacity counts items across all flows, not their sizes. Blocked writers are
 * notified round-robin across flows, but a notification does not reserve a slot.
 *
 * @template T  The type of the queued payloads. Payloads cannot be `undefined`.
 * @template F  The type of the flow IDs. Defaults to `string`.
 *
 * @example
 * ```ts
 * import { FairQueue } from '@divine/synchronization';
 *
 * const queue = new FairQueue<string>(8);
 * queue.push({ id: 'a', data: 'a1', size: 1 });
 * queue.push({ id: 'a', data: 'a2', size: 1 });
 * queue.push({ id: 'b', data: 'b1', size: 1 });
 * console.log(queue.shift(), queue.shift(), queue.shift()); // a1 b1 a2
 * ```
 *
 * @see M. Shreedhar and George Varghese,
 *      [Efficient Fair Queuing Using Deficit Round-Robin](http://www.ecs.umass.edu/ece/wolf/courses/ECE697J/papers/DRR.pdf).
 */
export class FairQueue<T, F = string> extends BlockingQueue<T, DRRData<T, F>> {
    private _writeCondition = new FairCondition<F>();

    /**
     * @param  capacity      The maximum number of buffered items. Defaults to `Number.MAX_SAFE_INTEGER`.
     * @throws {RangeError}  If the capacity is not a positive safe integer.
     */
    constructor(capacity?: number) {
        super(new DRRQueue<T, F>(), capacity);
    }

    protected _waitForWrite(data: DRRData<T, F>, options: WaitOptions): Promise<boolean> {
        return this._writeCondition.wait(data.id, options);
    }

    protected _notifyWriter(): void {
        this._writeCondition.notify();
    }

    protected _closeWriters(reason: unknown): void {
        this._writeCondition.close(reason);
    }
}
