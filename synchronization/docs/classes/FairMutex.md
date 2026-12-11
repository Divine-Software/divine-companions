# Class: FairMutex\<F\>

Like [Mutex](Mutex.md), but serves pending requests round-robin across active flows, in arrival order within
each flow. The single lock is shared across all flows; a flow ID does not identify the holder.

## Example

```ts
import { FairMutex } from '@divine/synchronization';
import type { FileHandle } from 'node:fs/promises';

const lock = new FairMutex();

async function append(file: FileHandle, tenantId: string, text: string): Promise<void> {
    // One busy tenant cannot starve the others while waiting for the lock
    await lock.protect(tenantId, () => file.appendFile(text));
}
```

## Type Parameters

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-f"></a> `F` | `string` | The type of the flow IDs. Defaults to `string`. |

## Constructors

### Constructor

> **new FairMutex**\<`F`\>(): `FairMutex`\<`F`\>

## Accessors

### closed

#### Get Signature

> **get** **closed**(): `boolean`

Whether the mutex is closed to new acquisitions.

## Methods

### \[dispose\]()

> **\[dispose\]**(): `void`

Closes the mutex with the default close reason.

***

### acquire()

#### Call Signature

> **acquire**(`id`, `options?`): `Promise`\<`Disposable`\>

Takes the lock without a timeout and returns a guard that unlocks it once when disposed.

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

Takes the lock with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

A guard that unlocks once when disposed, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

***

### close()

> **close**(`reason?`): `void`

Rejects pending and future acquisitions without interrupting the current holder.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### lock()

#### Call Signature

> **lock**(`id`, `options?`): `Promise`\<`true`\>

Takes the lock, waiting if necessary. Release it with [unlock](#unlock).

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`true` once the lock is acquired.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

> **lock**(`id`, `timeout`): `Promise`\<`boolean`\>

Takes the lock, with an optional timeout. Release it with [unlock](#unlock) on success.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`true` if the lock was acquired, or `false` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

***

### protect()

> **protect**\<`T`\>(`id`, `func`, `options?`): `Promise`\<`T`\>

Runs a callback with the lock held and releases it when the callback settles.

#### Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The resolved type of the callback's result. |

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `F` | The flow ID used when the request must wait. |
| `func` | () => `T` \| `Promise`\<`T`\> | The work that needs exclusive access. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal for acquisition only. |

#### Returns

The callback's result.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason, abort reason, or callback error. |

***

### throwIfClosed()

> **throwIfClosed**(): `void`

Throws the close reason if the mutex has been closed.

***

### tryLock()

> **tryLock**(): `boolean`

Tries to lock immediately without joining a flow.

#### Returns

Whether the lock was acquired. Release it with [unlock](#unlock).

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if closed. |

***

### unlock()

> **unlock**(): `void`

Releases a manually acquired lock. May be called after closure.
