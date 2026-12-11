# Class: FairSignal\<T, F\>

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

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-t"></a> `T` | - | The type of the values sent. A notification cannot send `undefined`. |
| <a id="type-parameter-f"></a> `F` | `string` | The type of the flow IDs. Defaults to `string`. |

## Constructors

### Constructor

> **new FairSignal**\<`T`, `F`\>(`initial?`): `FairSignal`\<`T`, `F`\>

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `initial?` | `T` | The value exposed before the first notification, if any. |

## Accessors

### closed

#### Get Signature

> **get** **closed**(): `boolean`

Whether the signal has been closed.

***

### value

#### Get Signature

> **get** **value**(): `T` \| `undefined`

The latest value sent, or the initial value before the first notification.

## Methods

### \[dispose\]()

> **\[dispose\]**(): `void`

Closes the signal with the default close reason.

***

### close()

> **close**(`reason?`): `void`

Rejects pending and future waits without changing `value`.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### notify()

> **notify**(`value`): `boolean`

Stores a value and delivers it to one pending waiter, if any. Does nothing if closed.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `value` | `T` | The value to store and deliver. |

#### Returns

Whether a waiter received the value.

#### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `value` is `undefined`, even if the signal is closed. |

***

### notifyAll()

> **notifyAll**(`value`): `boolean`

Stores a value and delivers it to all pending waiters. Does nothing if closed.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `value` | `T` | The value to store and deliver. |

#### Returns

Whether any waiter received the value.

#### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `value` is `undefined`, even if the signal is closed. |

***

### throwIfClosed()

> **throwIfClosed**(): `void`

Throws the close reason if the signal has been closed.

***

### wait()

#### Call Signature

> **wait**(`id`, `options?`): `Promise`\<`T`\>

Waits for a future notification without a timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used to schedule this waiter. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

The value sent by the notification.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

> **wait**(`id`, `timeout`): `Promise`\<`T` \| `undefined`\>

Waits for a future notification, with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used to schedule this waiter. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

The value sent by the notification, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |
