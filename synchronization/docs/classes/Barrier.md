# Class: Barrier

Brings a fixed number of asynchronous participants together at a reusable rendezvous.

Use [wait](#wait) for a single rendezvous, or use both phases to run work after everyone
arrives and before anyone starts the next cycle. Each participant must enter both phases exactly once per cycle.

## Example

```ts
import { Barrier } from '@divine/synchronization';

const barrier = new Barrier(2);
const values: number[] = [];
await Promise.all([1, 2].map(async (value) => {
    values.push(value);
    await barrier.wait();
    console.log(values.length); // 2
}));
```

## See

The reusable barrier in [The Little Book of Semaphores](https://greenteapress.com/wp/semaphores/)
     by Allen B. Downey.

## Constructors

### Constructor

```ts
new Barrier(_parties): Barrier;
```

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `_parties` | `number` | The number of participants required in each cycle. |

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the count is not a positive safe integer. |

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the barrier has been closed.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the barrier with the default close reason.

***

### close()

```ts
close(reason?): void;
```

Rejects pending and future waits in either phase.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The rejection reason. Defaults to an `InvalidStateError` DOM exception. |

***

### phase1()

```ts
phase1(): Promise<void>;
```

Registers this participant's arrival and waits for all participants to arrive.

After this resolves, call [phase2](#phase2) once before entering another cycle.

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | Rejects if all places in this cycle have already been taken. |
| `unknown` | Rejects with the close reason if the barrier is closed. |

***

### phase2()

```ts
phase2(): Promise<void>;
```

Waits for all participants to enter the second phase, making the barrier available for the next cycle.

Call only after this participant's [phase1](#phase1) has resolved.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Rejects with the close reason if the barrier is closed. |

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the barrier has been closed.

***

### wait()

```ts
wait(): Promise<void>;
```

Completes both phases without intervening work. Do not also call either phase for this participant and cycle.

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | Rejects if all places in this cycle have already been taken. |
| `unknown` | Rejects with the close reason if the barrier is closed. |
