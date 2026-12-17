# @divine/synchronization

## 2.0.0-beta.2

### Patch Changes

- 4120c94: `Fiber` constructor now accepts incoming `signal`/`fiberSignal`.
- 669b034: Use `fiberSignal: false` (not `signal: null`) to opt out of fiber signals.

## 2.0.0-beta.1

### Patch Changes

- 37ed72e: Published packages were broken.

## 2.0.0-beta.0

### Major Changes

- 0886519: Divine Synchronization is now published as **ESM** instead of CommonJS.
- d7f4a9a: No longer compile to *ES5* or provide a prebuilt browser bundle.
- fd59a1c: Change the license from MIT to **Apache-2.0**.

### Minor Changes

- 53c5ad5: Add `KeyedPool` for sharing closable values across concurrent callbacks, and `RateLimiter` for per-key, multi-rule quota.
- 67b6fe0: Signals, conditions, semaphores and mutexes can now be closed. Their wait methods accept either a timeout in
  milliseconds or an options object with `timeout` and/or `signal`; an aborted `AbortSignal` rejects the wait with its
  reason.
- aeb5430: Barriers and read-write locks can now be closed.
- 3feb5d6: Queues may now be closed. Writers are rejected at once, while readers may drain the remaining items. Queue waits can
  also be cancelled with an `AbortSignal`.
- e3dca46: PubSub topics can be closed, and publish/subscribe operations can be cancelled with an `AbortSignal`. Closing a topic
  rejects blocked publishers but lets existing subscribers drain their buffered messages before their async iterators
  complete normally.
- c47c01e: Add disposable guards for semaphore, mutex, lightswitch and read-write lock acquisitions. Closable primitives can now
  be closed with `Symbol.dispose`.
- 1f69324: Added `Fiber`/`FiberLocal` and made cancellable primitives fiber-aware. Backed by `AsyncLocalStorage` in Node and
  `Zone.js` in browsers.
- 055e3d8: Semaphores now expose their value.
- 4788993: Added initial-value support to `Signal`/`FairSignal`.
- 9f805ad: Added `retain()` to queues and pub/sub topics to remove buffered items that don’t match a predicate.
- 2c7f3a3: Add accept predicate to queue `shift()` and `shiftOrWait()`.
- f28ab89: Allow generic flow IDs (`F = string`) in `DRRQueue` and `Fair*` primitives.

### Patch Changes

- 1b9053f: Fix a `Lightswitch` acquisition race. Calling `unlock()` without a completed `lock()` now throws a `RangeError`.
- 0192b4a: `FairSemaphore`/`FairMutex` does not corrupt when an invalid ID is used.
- f8732db: `Queue` waiters could get stuck following sync push.
- 39fe7d7: Don't deliver to any subscriber when a `PubSub` filter throws.
- 2af5fd5: Remove timed-out waiters from conditions and signals.
- bd86d66: Fix `PubSub` subscription cleanup and error handling.
- 3cd240e: `DRRQueue` requires a positive finite quantum size and throws a `RangeError` otherwise.
- c1c0e86: `DRRQueue`: reset a flow's credit when its queue empties.
- 880a2af: `DRRQueue` rejects non-positive or non-finite item sizes with a `RangeError`.
- 3f99064: `DRRQueue`: remove flows when their queue empties.
- 1cbc84a: `DRRQueue` flows must not inherit prototype keys.
- 07f305e: `Queue` and `PubSub` capacities, `Barrier` party counts, and semaphore initial values must be safe integers (with values
  positive for capacities and party counts, and non-negative for semaphore counts). Invalid values throw `RangeError`.
- 9333b14: Use `performance.now()` (if available) instead of `Date.now()`.
- 12e4fd1: Fixed timeouts >= 2 \*\* 31 ms.
