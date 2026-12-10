# Class: ReadWriteLock

Allows concurrent readers or one exclusive writer.

A writer waiting for active readers to finish holds the entry gate so newly arriving readers cannot keep
extending that read group. The lock is not reentrant and does not support upgrading a reader to a writer.

## Example

```ts
import { ReadWriteLock } from '@divine/synchronization';

const lock = new ReadWriteLock();
const cache = new Map<string, string>();

async function get(key: string): Promise<string | undefined> {
    return lock.protectReader(() => cache.get(key));
}

async function put(key: string, value: string): Promise<void> {
    using _guard = await lock.acquireWriter();
    cache.set(key, value);
}
```

## See

The no-starve readers-writers solution in
     [The Little Book of Semaphores](https://greenteapress.com/wp/semaphores/) by Allen B. Downey.

## Constructors

### Constructor

```ts
new ReadWriteLock(): ReadWriteLock;
```

Creates an unlocked read/write lock.

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the lock is closed to new acquisitions.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the lock with the default close reason.

***

### acquireReader()

```ts
acquireReader(): Promise<Disposable>;
```

Waits for shared read access.

#### Returns

`Promise`\<`Disposable`\>

A guard that releases read access once when disposed.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason if the lock is closed. |

***

### acquireWriter()

```ts
acquireWriter(): Promise<Disposable>;
```

Waits for exclusive access.

#### Returns

`Promise`\<`Disposable`\>

A guard that releases write access once when disposed.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason if the lock is closed. |

***

### close()

```ts
close(reason?): void;
```

Rejects blocked and future acquisitions without revoking access already granted.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### protectReader()

```ts
protectReader<T>(func): Promise<T>;
```

Runs a callback with shared read access and releases it when the callback settles.

#### Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The resolved type of the callback's result. |

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `func` | () => `T` \| `Promise`\<`T`\> | The work that needs read access. |

#### Returns

`Promise`\<`T`\>

The callback's result.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or callback error. |

***

### protectWriter()

```ts
protectWriter<T>(func): Promise<T>;
```

Runs a callback with exclusive access and releases it when the callback settles.

#### Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t-1"></a> `T` | The resolved type of the callback's result. |

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `func` | () => `T` \| `Promise`\<`T`\> | The work that needs exclusive access. |

#### Returns

`Promise`\<`T`\>

The callback's result.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason or callback error. |

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the lock has been closed.
