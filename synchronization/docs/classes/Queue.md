# Class: Queue\<T\>

A first-in, first-out queue with optional capacity and asynchronous reads and writes.

Use `pushOrWait` to apply backpressure when the queue is full, and `shiftOrWait` to wait for an item.
Closing the queue stops writes but leaves buffered items available to readers.

## Example

```ts
import { Queue } from '@divine/synchronization';

const queue = new Queue<string>(1);
queue.push('first');
const pending = queue.pushOrWait('second');
console.log(queue.shift()); // first
await pending;
console.log(await queue.shiftOrWait()); // second
```

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The type of the queued items. Items cannot be `undefined`. |

## Constructors

### Constructor

> **new Queue**\<`T`\>(`capacity?`): `Queue`\<`T`\>

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `capacity?` | `number` | The maximum number of buffered items. Defaults to `Number.MAX_SAFE_INTEGER`. |

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the capacity is not a positive safe integer. |

## Accessors

### closed

#### Get Signature

> **get** **closed**(): `boolean`

Whether the queue has been closed to writes. Buffered items may still be read.

***

### length

#### Get Signature

> **get** **length**(): `number`

The number of buffered items.

## Methods

### \[dispose\]()

> **\[dispose\]**(): `void`

Closes the queue with the default close reason.

***

### close()

> **close**(`reason?`): `void`

Stops all writes and rejects blocked writers. Remaining items can still be read; once the queue is empty,
reads fail with the close reason.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The close reason. Defaults to an `InvalidStateError` DOM exception. |

***

### isEmpty()

> **isEmpty**(): `boolean`

Whether there are no buffered items.

***

### isFull()

> **isFull**(): `boolean`

Whether the queue is at capacity.

***

### push()

> **push**(`data`): `number`

Adds an item without waiting for space.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `data` | `T` | The item to enqueue, including its scheduling metadata for a [FairQueue](FairQueue.md). |

#### Returns

The new number of buffered items.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if closed. |
| `RangeError` | If the queue is full or a fair queue item has an invalid size. |
| `TypeError` | If the payload is `undefined` or a fair queue item has a non-string flow ID. |

***

### pushOrWait()

#### Call Signature

> **pushOrWait**(`data`, `options?`): `Promise`\<`number`\>

Adds an item, waiting for space without a timeout if necessary.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `data` | `T` | The item to enqueue, including its scheduling metadata for a [FairQueue](FairQueue.md). |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

The new number of buffered items.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason, abort reason, or an item validation error. |

#### Call Signature

> **pushOrWait**(`data`, `timeout`): `Promise`\<`number` \| `undefined`\>

Adds an item, waiting for space up to the optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `data` | `T` | The item to enqueue, including its scheduling metadata for a [FairQueue](FairQueue.md). |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

The new number of buffered items, or `undefined` if the wait timed out before enqueueing.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason, abort reason, or an item validation error. |

***

### retain()

> **retain**(`keep`): `number`

Keeps only the queued items for which `keep` returns `true`, preserving FIFO order within the queue or flow.
Wakes one blocked writer per removed item if enough writers are waiting. Also works on a closed queue.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `keep` | (`data`) => `boolean` | Returns `true` to keep an item and `false` to remove it. |

#### Returns

The number of removed items.

***

### shift()

> **shift**(`accept?`): `T` \| `undefined`

Removes the next item without waiting, even if the queue has been closed.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `accept?` | (`data`) => `boolean` | Optional predicate; items for which it returns `false` are discarded without charging flow deficit, waking one blocked writer per removed item. |

#### Returns

The next accepted item, or `undefined` if the queue is open and has no accepted items.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if the queue is both closed and has no accepted items remaining. |

***

### shiftOrWait()

#### Call Signature

> **shiftOrWait**(`options?`): `Promise`\<`T`\>

Removes the next accepted item, waiting without a timeout if necessary.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | [`UntimedShiftOptions`](../interfaces/UntimedShiftOptions.md)\<`T`\> \| ((`data`) => `boolean`) | An optional predicate or [UntimedShiftOptions](../interfaces/UntimedShiftOptions.md) for cancellation and filtering. |

##### Returns

The next accepted item.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason if closed and empty, or with the abort reason. |

#### Call Signature

> **shiftOrWait**(`timeout`): `Promise`\<`T` \| `undefined`\>

Removes the next accepted item, waiting up to the optional timeout if necessary.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`ShiftOptions`](../interfaces/ShiftOptions.md)\<`T`\> \| `undefined` | Milliseconds to wait, or [ShiftOptions](../interfaces/ShiftOptions.md) for timeout, cancellation, and filtering. |

##### Returns

The next accepted item, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason if closed and empty, or with the abort reason. |

***

### throwIfClosed()

> **throwIfClosed**(): `void`

Throws the close reason if the queue has been closed, even if it still contains items.
