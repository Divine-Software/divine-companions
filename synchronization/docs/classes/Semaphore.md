# Class: Semaphore

Counts permits for a shared resource. Pending requests are served in arrival order.

Use [protect](#protect) or dispose the guard from [acquire](#acquire) to
return a permit even when work fails. Manual calls to [take](#take) or
[wait](#wait) must be paired with [signal](#signal) on success.

## Example

```ts
import { Semaphore } from '@divine/synchronization';

const slots = new Semaphore(2);

async function fetchAll(urls: string[]): Promise<string[]> {
    // At most two requests are in flight at once
    return Promise.all(urls.map((url) => slots.protect(async () => {
        const response = await fetch(url);
        return response.text();
    })));
}
```

## Constructors

### Constructor

```ts
new Semaphore(_value): Semaphore;
```

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `_value` | `number` | The initial number of permits. |

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the count is not a non-negative safe integer. |

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the semaphore is closed to new acquisitions.

***

### value

#### Get Signature

```ts
get value(): number;
```

The permit balance: positive for available permits, negative for pending requests.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the semaphore with the default close reason.

***

### acquire()

#### Call Signature

```ts
acquire(options?): Promise<Disposable>;
```

Takes a permit without a timeout and returns a guard that releases it once when disposed.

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

Takes a permit with an optional timeout.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`Disposable` \| `undefined`\>

A guard that releases the permit once when disposed, or `undefined` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

***

### close()

```ts
close(reason?): void;
```

Rejects pending and future acquisitions without revoking permits already acquired.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### protect()

```ts
protect<T>(func, options?): Promise<T>;
```

Acquires a permit, runs the callback, and returns the permit when the callback settles.

#### Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The resolved type of the callback's result. |

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `func` | () => `T` \| `Promise`\<`T`\> | The work to run while holding the permit. |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal for acquisition only. |

#### Returns

`Promise`\<`T`\>

The callback's result.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason, abort reason, or callback error. |

***

### signal()

```ts
signal(): void;
```

Adds one permit, passing it to a pending waiter if one exists. May be called after closure.

***

### take()

```ts
take(): boolean;
```

Tries to take a permit immediately without waiting.

#### Returns

`boolean`

Whether a permit was taken. Return it with [signal](#signal).

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if closed. |

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the semaphore has been closed.

***

### wait()

#### Call Signature

```ts
wait(options?): Promise<true>;
```

Takes a permit, waiting if necessary. Return it with [signal](#signal).

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | [`UntimedWaitOptions`](../interfaces/UntimedWaitOptions.md) | An optional abort signal. |

##### Returns

`Promise`\<`true`\>

`true` once a permit is taken.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |

#### Call Signature

```ts
wait(timeout): Promise<boolean>;
```

Takes a permit, with an optional timeout. Return it with [signal](#signal) on success.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `timeout` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) \| `undefined` | Milliseconds to wait, or options for timeout and cancellation. |

##### Returns

`Promise`\<`boolean`\>

`true` if a permit was taken, or `false` on timeout.

##### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or the abort reason. |
