# Class: FairSignal\<T\>

Like [Signal](Signal.md), but selects pending waiters round-robin across active flows, in arrival order within a flow.

## Example

```ts
import { FairSignal } from '@divine/synchronization';

const jobs = new FairSignal<string>();
const a1 = jobs.wait('a');
const a2 = jobs.wait('a');
const b1 = jobs.wait('b');

jobs.notify('first');
jobs.notify('second');
jobs.notify('third');
console.log(await a1, await b1, await a2); // first second third
```

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The type of the values sent. A notification cannot send `undefined`. |

## Constructors

### Constructor

```ts
new FairSignal<T>(initial?): FairSignal<T>;
```

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `initial?` | `T` | The value exposed before the first notification, if any. |

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the signal has been closed.

***

### value

#### Get Signature

```ts
get value(): T | undefined;
```

The latest value sent, or the initial value before the first notification.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the signal with the default close reason.

***

### close()

```ts
close(reason?): void;
```

Rejects pending and future waits without changing `value`.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### notify()

```ts
notify(value): boolean;
```

Stores a value and delivers it to one pending waiter, if any. Does nothing if closed.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `value` | `T` | The value to store and deliver. |

#### Returns

`boolean`

Whether a waiter received the value.

#### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `value` is `undefined`, even if the signal is closed. |

***

### notifyAll()

```ts
notifyAll(value): boolean;
```

Stores a value and delivers it to all pending waiters. Does nothing if closed.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `value` | `T` | The value to store and deliver. |

#### Returns

`boolean`

Whether any waiter received the value.

#### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `value` is `undefined`, even if the signal is closed. |

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the signal has been closed.

***

### wait()

#### Call Signature

```ts
wait(id, options?): Promise<T>;
```

Waits for a future notification without a timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `string` | The flow ID used to schedule this waiter. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`Promise`\<`T`\>

The value sent by the notification.

##### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | Rejects if `id` is not a string. |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

```ts
wait(id, timeout): Promise<T | undefined>;
```

Waits for a future notification, with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `string` | The flow ID used to schedule this waiter. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`T` \| `undefined`\>

The value sent by the notification, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | Rejects if `id` is not a string. |
| `unknown` | Rejects with the close reason or the abort reason. |
