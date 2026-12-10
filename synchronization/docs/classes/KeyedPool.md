# Class: KeyedPool\<K, V\>

Shares one closable value among overlapping callbacks for the same key.

The pool creates a value on demand and closes it when the last callback using it settles, even on failure.
It does not cache idle values or serialize callbacks. Do not retain the value or use it outside the callback.

## Examples

Serialize work for each account without blocking work for other accounts:

```ts
import { KeyedPool, Mutex } from '@divine/synchronization';

const locks = new KeyedPool((_accountId: string) => new Mutex());

function runForAccount<T>(accountId: string, work: () => Promise<T>): Promise<T> {
    return locks.with(accountId, async (mutex) => {
        using _lock = await mutex.acquire();
        return await work();
    });
}
```

Share an abort signal among overlapping requests to the same origin:

```ts
import { KeyedPool } from '@divine/synchronization';

const requests = new KeyedPool((_origin: string) => {
    const controller = new AbortController();
    return { signal: controller.signal, close: (reason?: unknown) => controller.abort(reason) };
});

function fetchText(url: URL): Promise<string> {
    return requests.with(url.origin, async ({ signal }) => {
        const response = await fetch(url, { signal });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        return response.text();
    });
}

// Call requests.close() at shutdown to abort in-flight requests.
```

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-k"></a> `K` | The type of the keys used to share values. |
| <a id="type-parameter-v"></a> `V` *extends* [`Closable`](../interfaces/Closable.md) | The type of the closable value shared by callbacks for a key. |

## Constructors

### Constructor

```ts
new KeyedPool<K, V>(_factory): KeyedPool<K, V>;
```

Creates a pool without creating any values.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `_factory` | (`key`) => `V` | Synchronously creates a fresh value for a key on demand. The pool owns and closes the value. |

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the pool has been closed to new callbacks.

***

### size

#### Get Signature

```ts
get size(): number;
```

The number of keys with at least one active callback, including callbacks still settling after closure.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the pool with the default close reason.

***

### close()

```ts
close(reason?): void;
```

Rejects new calls to [with](#with) and closes active values without waiting for callbacks.

Closing a value may interrupt work using it, but the pool does not cancel callbacks itself. The last callback
still closes its value when it settles, so values must tolerate being closed again.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | Passed to active values and used to reject subsequent calls to `with`. Defaults to an `InvalidStateError` DOM exception. |

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | If an active value's `close` throws. |

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the pool has been closed.

***

### with()

```ts
with<T>(key, callback): Promise<T>;
```

Runs a callback with the value for a key, creating the value if no callback is using it yet.

#### Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The resolved type of the callback's result. |

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `key` | `K` | The key used to look up or create the value. |
| `callback` | (`value`) => `T` \| `PromiseLike`\<`T`\> | Uses the value. Return or await all work that depends on it before the callback settles. |

#### Returns

`Promise`\<`T`\>

A promise that resolves to the callback's result after releasing its use of the value.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason if the pool is closed, or with an error from the factory, callback, or value cleanup. |
