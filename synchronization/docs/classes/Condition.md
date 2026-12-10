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

```ts
new Condition(): Condition;
```

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the condition has been closed.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the condition with the default close reason.

***

### close()

```ts
close(reason?): void;
```

Rejects pending and future waits.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### notify()

```ts
notify(): boolean;
```

Wakes one pending waiter. Returns `false` if there are no waiters or the condition is closed.

***

### notifyAll()

```ts
notifyAll(): boolean;
```

Wakes all pending waiters. Returns whether any waiter was woken.

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the condition has been closed.

***

### wait()

#### Call Signature

```ts
wait(options?): Promise<true>;
```

Waits for a future notification without a timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`Promise`\<`true`\>

`true` when notified.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

```ts
wait(timeout): Promise<boolean>;
```

Waits for a future notification, with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`boolean`\>

`true` when notified, or `false` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |
