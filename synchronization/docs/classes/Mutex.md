# Class: Mutex

Grants exclusive access to a shared resource, serving pending requests in arrival order.

The mutex does not track ownership and is not reentrant. Use [protect](#protect) or
[acquire](#acquire) for automatic release, or pair each successful manual lock with
[unlock](#unlock).

## Example

```ts
import { Mutex } from '@divine/synchronization';

const lock = new Mutex();
let balance = 0;

async function deposit(amount: number, audit: (balance: number) => Promise<void>): Promise<void> {
    using _guard = await lock.acquire();
    balance += amount;
    await audit(balance); // No other deposit can interleave here
}
```

## Constructors

### Constructor

```ts
new Mutex(): Mutex;
```

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the mutex is closed to new acquisitions.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the mutex with the default close reason.

***

### acquire()

#### Call Signature

```ts
acquire(options?): Promise<Disposable>;
```

Takes the lock without a timeout and returns a guard that unlocks it once when disposed.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

```ts
acquire(timeout): Promise<Disposable | undefined>;
```

Takes the lock with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`Disposable` \| `undefined`\>

A guard that unlocks once when disposed, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

***

### close()

```ts
close(reason?): void;
```

Rejects pending and future acquisitions without interrupting the current holder.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### lock()

#### Call Signature

```ts
lock(options?): Promise<true>;
```

Takes the lock, waiting if necessary. Release it with [unlock](#unlock).

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`Promise`\<`true`\>

`true` once the lock is acquired.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

```ts
lock(timeout): Promise<boolean>;
```

Takes the lock, with an optional timeout. Release it with [unlock](#unlock) on success.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`boolean`\>

`true` if the lock was acquired, or `false` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

***

### protect()

```ts
protect<T>(func, options?): Promise<T>;
```

Runs a callback with the lock held and releases it when the callback settles.

#### Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The resolved type of the callback's result. |

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `func` | () => `T` \| `Promise`\<`T`\> | The work that needs exclusive access. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal for acquisition only. |

#### Returns

`Promise`\<`T`\>

The callback's result.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason, abort reason, or callback error. |

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the mutex has been closed.

***

### tryLock()

```ts
tryLock(): boolean;
```

Tries to lock immediately without waiting.

#### Returns

`boolean`

Whether the lock was acquired. Release it with [unlock](#unlock).

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if closed. |

***

### unlock()

```ts
unlock(): void;
```

Releases a manually acquired lock. May be called after closure.

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the mutex is already unlocked. |
