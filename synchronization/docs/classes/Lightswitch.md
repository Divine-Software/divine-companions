# Class: Lightswitch

Lets overlapping callers share a single semaphore permit.

The first caller takes a permit, others join the same acquisition, and the last caller to release returns the
permit. A lightswitch does not serialize its callers; it is useful when a group should act as one semaphore user.

## Example

```ts
import { Lightswitch, Semaphore } from '@divine/synchronization';

const resource = new Semaphore(1);
const readers = new Lightswitch(resource);

async function read<T>(work: () => Promise<T>): Promise<T> {
    using _guard = await readers.acquire();
    return await work();
}

// An exclusive writer can use resource.protect() directly.
```

## See

The lightswitch pattern in [The Little Book of Semaphores](https://greenteapress.com/wp/semaphores/)
     by Allen B. Downey.

## Constructors

### Constructor

```ts
new Lightswitch(_semaphore): Lightswitch;
```

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `_semaphore` | [`Semaphore`](Semaphore.md) | The semaphore from which the group shares one permit. |

## Methods

### acquire()

```ts
acquire(): Promise<Disposable>;
```

Joins the group and waits for its shared permit.

#### Returns

`Promise`\<`Disposable`\>

A guard that leaves the group once when disposed.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the underlying semaphore's close reason. |

***

### lock()

```ts
lock(): Promise<void>;
```

Joins the group and waits for its shared permit. Pair every successful call with
[unlock](#unlock).

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the underlying semaphore's close reason. |

***

### unlock()

```ts
unlock(): void;
```

Leaves the group, returning its shared permit if this is the last caller.

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If no caller has outstanding membership. |
