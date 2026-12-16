# The Divine Synchronization Library

## Introduction

Many *JavaScript* or *TypeScript* developers don't think much about synchronization, even if they should. While it's true
that JavaScript in *Node.js* or on the web is single-threaded, anytime an asynchronous function call is invoked,
something else might be executed before control is handed back to your callback.

This library contains a classical set of high-quality synchronization primitives that can be used to protect critical
sections in such code.

It's written in *TypeScript* and works equally well in *Node.js* or in any web browser.

## About fairness

Most synchronization primitives in this library has a "fair" counterpart, that requires the waiter to provide an ID
token. The waiters are then woken up not in FIFO order but in such a way that each ID is processed before a waiter with
a duplicate ID.

## Timeouts, cancellation and closing

The blocking `wait()`/`lock()` methods of `Condition`, `Signal`, `Semaphore` and `Mutex`, as well as `pushOrWait()` and
`shiftOrWait()` of `Queue`, `publishOrWait()` and `subscribe()` of `PubSub` (and their fair variants) accept either a
timeout in milliseconds or an options object with `timeout` and/or `signal` (an `AbortSignal`):

* When the timeout expires, `Condition`, `Semaphore` and `Mutex` waits resolve to `false`; `Signal` waits and queue
  reads/writes resolve to `undefined`. A timed `PubSub.subscribe()` yields `undefined`, while `publishOrWait()`
  resolves to the number of subscribers that accepted the message.
* When the signal is aborted, the call rejects with the signal's `reason`. An already aborted signal rejects at once.
  Inside a `Fiber`, blocking waits also observe the current fiber's abort automatically; pass `{ signal: null }` to
  opt out (for example, when acquiring a lock during `finally` cleanup).

These primitives can also be closed with `close(reason?)`, which rejects all current and future waiters with `reason`
(a `DOMException` named `InvalidStateError` by default). Releasing a closed primitive (`signal()`, `unlock()`,
`notify()`) is allowed, so cleanup code in `finally` blocks keeps working during shutdown. `protect()` accepts a signal,
but never a timeout.

Closing a queue stops all writes and rejects blocked writers, but the remaining items can still be read. Readers get
the close reason only once the queue is empty.

Queues, `DRRQueue` and PubSubs also have `retain(keep)`, which keeps only the buffered items for which `keep`
returns `true` and returns the number removed. Freed capacity wakes blocked writers or publishers. A PubSub filters
each subscriber's buffer; messages already delivered cannot be recalled.

Closing a PubSub stops publishing and rejects blocked publishers with the close reason. Existing subscribers drain
their queued messages, then their async iterators complete normally. Subscribing to an already closed PubSub rejects
the first `next()` call with the close reason rather than throwing synchronously. Aborting a subscription rejects the
pending `next()` call and unsubscribes it (if `publishOrWait()` rejects, subscribers that already accepted the message
may still receive it).

On runtimes supporting Explicit Resource Management, closable primitives can be closed with `using`:

```ts
using queue = new Queue<number>();
```

`Semaphore`, `FairSemaphore`, `Mutex` and `FairMutex` provide `acquire()` methods that return a disposable guard.
The fair variants take a flow ID as their first argument:

```ts
using lock = await mutex.acquire({ signal });
```

An acquisition with a timeout returns `undefined` if it times out. `Lightswitch.acquire()` and
`ReadWriteLock.acquireReader()`/`acquireWriter()` return equivalent guards. PubSub subscriptions are async-disposable;
disposing one unsubscribes it.

## Provided primitives

This section lists the synchronization primitives provided by this library.

### `DRRQueue`

Although not really a classical primitive, it's a fair queue based on the paper [Efficient Fair Queuing Using Deficit
Round-Robin](http://www.ecs.umass.edu/ece/wolf/courses/ECE697J/papers/DRR.pdf). It's more or less just a *TypeScript*
rewrite of Matt Lavin's [drr-fair-queue](https://github.com/mdlavin/drr-fair-queue).

This queue is the foundation of all the "fair" variants of the synchronization primitives.

### `Queue` and `FairQueue`

A blocking queue (strict FIFO, or fair).

### `Condition` and `FairCondition`

A condition variable implementation with `notify()`, `notifyAll` and `wait()` methods.

### `Signal` and `FairSignal`

A trivial extension to the condition variable that allows a value to be passed to the waiter.

***NOTE***: *Don't mistake this for a* Pub/Sub *primitive!* While possible, it's very difficult to use these two
primitives as event emitters without losing messages. See below instead.

### `PubSub` and `FairPubSub`

A *Pub/Sub* primitive, with configurable capacity, blocking publishing and generator-based subscription, suitable to be
used in a `for await`-loop.

### `Semaphore` and `FairSemaphore`

A classical semaphore that can be signaled and waited for. There is also a non-blocking `take()` method available.

### `Mutex` and `FairMutex`

Just a semaphore initialized to 1 and with more appropriate method names.

### `Barrier`, `Lightswitch` and `ReadWriteLock`

A few extra primitives taken more or less verbatim from the [The Little Book of
Semaphores](http://greenteapress.com/wp/semaphores/) by Allen B. Downey. There are no fair variants of these.

`Barrier` and `ReadWriteLock` can be closed, but do not support `AbortSignal` cancellation. `Lightswitch` shares its
semaphore with its caller; close that semaphore to reject its pending and future `lock()` calls.

### `Fiber` and `FiberLocal`

Think of a `Fiber` as a lightweight, cooperative *thread* for asynchronous JavaScript — and `FiberLocal` as its
*thread-local storage (TLS)*. Just like a thread, a fiber gives an `async` task its own identity (`Fiber.current`),
per-fiber variables (`FiberLocal`) that follow it across `await` boundaries without passing them through every function
call, and cooperative cancellation (`abort()`/`close()`). Starting a `Fiber` inside another fiber links cancellation
from parent to child and snapshots inheritable (`recursive`) `FiberLocal` values:

```ts
const requestId = new FiberLocal(() => 'none', 'requestId', true);

const worker = new Fiber(async (id: string) => {
    requestId.set(id);
    await condition.wait(); // Automatically rejects if worker.abort() is called
});

worker.start('req-42');
await worker.close(); // Aborts and waits for cleanup to finish
```

Use `fiber.signal` to pass a lazy `AbortSignal` to external APIs like `fetch()`, `fiber.status` to inspect the
lifecycle (`'pending' | 'running' | 'completed' | 'aborted' | 'failed'`), and `FiberLocal.tryGet()` for non-throwing
reads outside a fiber. `Fiber` is also async-disposable (`await using worker = new Fiber(...)`). Use
`Fiber.enable('node' | 'zone')` to select the backend explicitly instead of autodetecting.

#### Fibers in browsers

`Fiber` and `FiberLocal` prefer `AsyncLocalStorage` on Node.js. On the web, install and load Zone.js **before** the
fiber module. The library does not load Zone.js or patch globals on its own.

```ts
import 'zone.js';
import { Fiber } from '@divine/synchronization';

const fiber = new Fiber(async () => {
    await Promise.resolve();
    console.log(Fiber.current?.name);
});
fiber.start().catch(console.error);
```

For this example, configure your browser build to downlevel `async`/`await` to Promise continuations (for example,
TypeScript's `target: "ES2016"`). Native `await` in code that accesses `Fiber.current` or `FiberLocal`, including in
dependencies, can lose the fiber context. The backend rejects native async entry functions but cannot detect every
helper that uses native `await`.

### `KeyedPool`

Shares one closable value, such as a `Mutex`, among overlapping callbacks that use the same key. The value is created
on demand and closed when the last callback using it settles, so idle keys cost nothing:

```ts
const locks = new KeyedPool((_accountId: string) => new Mutex());

await locks.with(accountId, (mutex) => mutex.protect(() => updateAccount(accountId)));
```

### `RateLimiter`

A per-key [token bucket](https://en.wikipedia.org/wiki/Token_bucket) rate limiter. Every rule applies to every key, and a
charge consumes quota from all of a key's buckets or none of them, so burst and sustained limits can be combined.
Charges can be weighted, waited for (with a timeout or `AbortSignal`) and refunded:

```ts
const limiter = new RateLimiter([
    { limit: 10, period: 1_000  },  // Bursts of up to 10 per second
    { limit: 60, period: 60_000 },  // ... but at most 60 per minute
]);

if (!limiter.limit(clientId).take()) {
    throw new Error('Too many requests');
}
```

The number of tracked keys can be capped, and fully refilled keys are reclaimed automatically. `retain()` passes each
key and the milliseconds until it is fully refilled, for custom cleanup. Quota is local to the limiter instance.

## API documentation

The complete [API reference](https://github.com/Divine-Software/divine-companions/tree/master/synchronization/docs)
is generated from the TSDoc comments in the source code.
