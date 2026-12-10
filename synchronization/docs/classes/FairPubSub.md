# Class: FairPubSub\<T\>

Like [PubSub](PubSub.md), but schedules messages by flow within each subscriber's buffer using deficit round robin.

Publishers supply [DRRData](../interfaces/DRRData.md); subscriber filters and iterators see only the payload. Messages within a
flow keep their order, and capacity counts messages across all flows in each subscription.

## Example

```ts
import { FairPubSub } from '@divine/synchronization';

const events = new FairPubSub<string>(16);
const stream = events.subscribe();
events.publish({ id: 'a', data: 'a1', size: 1 });
events.publish({ id: 'a', data: 'a2', size: 1 });
events.publish({ id: 'b', data: 'b1', size: 1 });
events.close();

for await (const event of stream) {
    console.log(event); // a1, b1, a2
}
```

## See

M. Shreedhar and George Varghese,
     [Efficient Fair Queuing Using Deficit Round-Robin](http://www.ecs.umass.edu/ece/wolf/courses/ECE697J/papers/DRR.pdf).

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The type of the published payloads. Payloads cannot be `undefined`. |

## Constructors

### Constructor

```ts
new FairPubSub<T>(_capacity?): FairPubSub<T>;
```

#### Parameters

| Parameter | Type | Default value | Description |
| ------ | ------ | ------ | ------ |
| `_capacity?` | `number` | `Number.MAX_SAFE_INTEGER` | The maximum items buffered per subscriber. Defaults to `Number.MAX_SAFE_INTEGER`. |

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the capacity is not a positive safe integer. |

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the topic is closed to publishing. Existing subscribers may still have messages to read.

***

### subscribers

#### Get Signature

```ts
get subscribers(): number;
```

The number of registered subscriptions, including any still draining after closure.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the topic with the default close reason.

***

### close()

```ts
close(reason?): void;
```

Stops publishing and rejects blocked publishers. Existing subscriptions finish normally after draining
their buffers. A subscription created after closure fails on its first read.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The close reason. Defaults to an `InvalidStateError` DOM exception. |

***

### publish()

```ts
publish(data): number;
```

Publishes to matching subscribers without waiting, skipping any subscriber whose buffer is full.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `data` | [`DRRData`](../interfaces/DRRData.md) | The message, including its scheduling metadata for FairPubSub. |

#### Returns

`number`

The number of subscribers for which the message was enqueued.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason, a subscriber filter error, or an item validation error. |

***

### publishOrWait()

```ts
publishOrWait(data, options?): Promise<number>;
```

Publishes to matching subscribers, waiting for space in each subscriber's buffer if necessary.

Subscribers that unsubscribe or time out before accepting the message are not counted. Delivery is not
atomic: a timeout, abort, or error does not retract messages already enqueued for other subscribers.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `data` | [`DRRData`](../interfaces/DRRData.md) | The message, including its scheduling metadata for FairPubSub. |
| `options?` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) | Milliseconds to wait for space, or options for timeout and cancellation. |

#### Returns

`Promise`\<`number`\>

The number of subscribers for which the message was enqueued.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason, abort reason, filter error, or item validation error. |

***

### retain()

```ts
retain(keep): number;
```

Keeps only buffered messages for which `keep` returns `true`, across all active subscriptions.
Freeing buffer space can unblock publishers. Messages already delivered to subscribers cannot be recalled.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `keep` | (`data`) => `boolean` | Returns `true` to keep a message and `false` to remove it. |

#### Returns

`number`

The total number of buffered deliveries removed across all subscriptions.

***

### subscribe()

#### Call Signature

```ts
subscribe(filter?): AsyncGenerator<T, void>;
```

Subscribes immediately, before the first call to the iterator's `next()`.

Exit a `for await` loop or call the iterator's `return()` to unsubscribe. Iteration rejects on cancellation
or if the topic was already closed when subscribing.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `filter?` | \| [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) \| ((`data`) => `boolean`) | A payload filter, or options containing an abort signal. |

##### Returns

`AsyncGenerator`\<`T`, `void`\>

An async iterator over matching messages, or all messages when no filter is given.

#### Call Signature

```ts
subscribe(filter, options): AsyncGenerator<T, void>;
```

Subscribes immediately with a payload filter and no read timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `filter` | ((`data`) => `boolean`) \| `undefined` | Returns `true` to receive a message, or omit it to receive every message. |
| `options` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. Iteration rejects with its reason on cancellation. |

##### Returns

`AsyncGenerator`\<`T`, `void`\>

An async iterator over matching messages.

#### Call Signature

```ts
subscribe(options): AsyncGenerator<T | undefined, void>;
```

Subscribes immediately to all messages with an optional timeout for each read.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait per read, or options for timeout and cancellation. |

##### Returns

`AsyncGenerator`\<`T` \| `undefined`, `void`\>

An async iterator that yields `undefined` on a read timeout without ending the subscription.

#### Call Signature

```ts
subscribe(filter, timeout): AsyncGenerator<T | undefined, void>;
```

Subscribes immediately with a payload filter and an optional timeout for each read.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `filter` | ((`data`) => `boolean`) \| `undefined` | Returns `true` to receive a message, or pass `undefined` to receive every message. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait per read, or options for timeout and cancellation. |

##### Returns

`AsyncGenerator`\<`T` \| `undefined`, `void`\>

An async iterator that yields `undefined` on a read timeout without ending the subscription.

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the topic has been closed.
