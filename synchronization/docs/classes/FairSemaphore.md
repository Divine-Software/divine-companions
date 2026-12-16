# Class: FairSemaphore\<F\>

Like [Semaphore](Semaphore.md), but serves pending requests round-robin across active flows, in arrival order within
each flow. A flow ID is a scheduling key, not a separate permit pool.

## Example

```ts
import { FairSemaphore } from '@divine/synchronization';

const slots = new FairSemaphore(2);
async function run<T>(accountId: string, work: () => Promise<T>): Promise<T> {
    return slots.protect(accountId, work);
}
```

## Type Parameters

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-f"></a> `F` | `string` | The type of the flow IDs. Defaults to `string`. |

## Constructors

### Constructor

> **new FairSemaphore**\<`F`\>(`_permits`): `FairSemaphore`\<`F`\>

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `_permits` | `number` | The initial number of permits. |

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the count is not a non-negative safe integer. |

## Accessors

### closed

#### Get Signature

> **get** **closed**(): `boolean`

Whether the semaphore is closed to new acquisitions.

***

### value

#### Get Signature

> **get** **value**(): `number`

The permit balance: positive for available permits, negative for pending requests.

## Methods

### \[dispose\]()

> **\[dispose\]**(): `void`

Closes the semaphore with the default close reason.

***

### acquire()

#### Call Signature

> **acquire**(`id`, `options?`): `Promise`\<`Disposable`\>

Takes a permit without a timeout and returns a guard that releases it once when disposed.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

> **acquire**(`id`, `timeout`): `Promise`\<`Disposable` \| `undefined`\>

Takes a permit with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

A guard that releases the permit once when disposed, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

***

### close()

> **close**(`reason?`): `void`

Rejects pending and future acquisitions without revoking permits already acquired.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### protect()

> **protect**\<`T`\>(`id`, `func`, `options?`): `Promise`\<`T`\>

Acquires a permit, runs the callback, and returns the permit when the callback settles.

#### Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The resolved type of the callback's result. |

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `func` | () => `T` \| `Promise`\<`T`\> | The work to run while holding the permit. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal for acquisition only. |

#### Returns

The callback's result.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason, abort reason, or callback error. |

***

### signal()

> **signal**(): `void`

Adds one permit, passing it to a pending waiter if one exists. May be called after closure.

***

### take()

> **take**(): `boolean`

Tries to take a permit immediately without joining a flow.

#### Returns

Whether a permit was taken. Return it with [signal](#signal).

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if closed. |

***

### throwIfClosed()

> **throwIfClosed**(): `void`

Throws the close reason if the semaphore has been closed.

***

### wait()

#### Call Signature

> **wait**(`id`, `options?`): `Promise`\<`true`\>

Takes a permit, waiting if necessary. Return it with [signal](#signal).

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`true` once a permit is taken.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

> **wait**(`id`, `timeout`): `Promise`\<`boolean`\>

Takes a permit, with an optional timeout. Return it with [signal](#signal) on success.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`true` if a permit was taken, or `false` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |
