# Class: Condition

Wakes asynchronous waiters in arrival order without sending a value.

Notifications are not saved for future waits. Keep the state being observed separately and recheck it after
each wakeup; a notification does not reserve the state or any associated resource.

## Example

```ts
import { Condition } from '@divine/synchronization';

const changed = new Condition();
let ready = false;

async function waitUntilReady(): Promise<void> {
    while (!ready) {
        await changed.wait();
    }
}

const pending = waitUntilReady();
ready = true;
changed.notifyAll();
await pending;
```

## Constructors

### Constructor

> **new Condition**(): `Condition`

## Accessors

### closed

#### Get Signature

> **get** **closed**(): `boolean`

Whether the condition has been closed.

## Methods

### \[dispose\]()

> **\[dispose\]**(): `void`

Closes the condition with the default close reason.

***

### close()

> **close**(`reason?`): `void`

Rejects pending and future waits.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### notify()

> **notify**(): `boolean`

Wakes one pending waiter. Returns `false` if there are no waiters or the condition is closed.

***

### notifyAll()

> **notifyAll**(): `boolean`

Wakes all pending waiters. Returns whether any waiter was woken.

***

### throwIfClosed()

> **throwIfClosed**(): `void`

Throws the close reason if the condition has been closed.

***

### wait()

#### Call Signature

> **wait**(`options?`): `Promise`\<`true`\>

Waits for a future notification without a timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`true` when notified.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

> **wait**(`timeout`): `Promise`\<`boolean`\>

Waits for a future notification, with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`true` when notified, or `false` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |
