# Class: FairCondition

Like [Condition](Condition.md), but selects pending waiters round-robin across active flows, in arrival order within a flow.

## Example

```ts
import { FairCondition } from '@divine/synchronization';

const changed = new FairCondition();
const woken: string[] = [];
const waiters = [
    changed.wait('a').then(() => woken.push('a1')),
    changed.wait('a').then(() => woken.push('a2')),
    changed.wait('b').then(() => woken.push('b1')),
];

changed.notifyAll();
await Promise.all(waiters);
console.log(woken); // ['a1', 'b1', 'a2']: flow b is not stuck behind flow a
```

## Constructors

### Constructor

```ts
new FairCondition(): FairCondition;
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
wait(id, options?): Promise<true>;
```

Waits for a future notification without a timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `string` | The flow ID used to schedule this waiter. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`Promise`\<`true`\>

`true` when notified.

##### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | Rejects if `id` is not a string. |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

```ts
wait(id, timeout): Promise<boolean>;
```

Waits for a future notification, with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `id` | `string` | The flow ID used to schedule this waiter. |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`boolean`\>

`true` when notified, or `false` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | Rejects if `id` is not a string. |
| `unknown` | Rejects with the close reason or the abort reason. |
