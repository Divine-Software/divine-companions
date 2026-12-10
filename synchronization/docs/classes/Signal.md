# Class: Signal\<T\>

Sends values to asynchronous waiters in arrival order and exposes the latest value separately.

A wait only observes future notifications. A value sent with no waiters updates [value](#value)
but is not queued for a later wait.

## Example

```ts
import { Signal } from '@divine/synchronization';

const status = new Signal('starting');
const next = status.wait();
status.notifyAll('ready');
console.log(await next, status.value); // ready ready
```

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The type of the values sent. A notification cannot send `undefined`. |

## Constructors

### Constructor

```ts
new Signal<T>(initial?): Signal<T>;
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
wait(options?): Promise<T>;
```

Waits for a future notification without a timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`Promise`\<`T`\>

The value sent by the notification.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

```ts
wait(timeout): Promise<T | undefined>;
```

Waits for a future notification, with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`T` \| `undefined`\>

The value sent by the notification, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |
