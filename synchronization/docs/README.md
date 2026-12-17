# @divine/synchronization

## Classes

- [Barrier](classes/Barrier.md)
- [Condition](classes/Condition.md)
- [DRRQueue](classes/DRRQueue.md)
- [FairCondition](classes/FairCondition.md)
- [FairMutex](classes/FairMutex.md)
- [FairPubSub](classes/FairPubSub.md)
- [FairQueue](classes/FairQueue.md)
- [FairSemaphore](classes/FairSemaphore.md)
- [FairSignal](classes/FairSignal.md)
- [Fiber](classes/Fiber.md)
- [FiberLocal](classes/FiberLocal.md)
- [KeyedPool](classes/KeyedPool.md)
- [Lightswitch](classes/Lightswitch.md)
- [Mutex](classes/Mutex.md)
- [PubSub](classes/PubSub.md)
- [Queue](classes/Queue.md)
- [RateLimit](classes/RateLimit.md)
- [RateLimiter](classes/RateLimiter.md)
- [ReadWriteLock](classes/ReadWriteLock.md)
- [Semaphore](classes/Semaphore.md)
- [Signal](classes/Signal.md)

## Interfaces

- [Closable](interfaces/Closable.md)
- [DRRData](interfaces/DRRData.md)
- [FiberOptions](interfaces/FiberOptions.md)
- [RateLimitRule](interfaces/RateLimitRule.md)
- [ShiftOptions](interfaces/ShiftOptions.md)
- [UntimedShiftOptions](interfaces/UntimedShiftOptions.md)
- [UntimedWaitOptions](interfaces/UntimedWaitOptions.md)
- [WaitOptions](interfaces/WaitOptions.md)

## Type Aliases

- [FiberEntry](type-aliases/FiberEntry.md)
- [FiberResult](type-aliases/FiberResult.md)
- [FiberStatus](type-aliases/FiberStatus.md)
- [RateLimitRefund](type-aliases/RateLimitRefund.md)

## Accessors

### closed

#### Get Signature

> **get** **closed**(): `boolean`

Whether the queue has been closed to writes. Buffered items may still be read.

***

### length

#### Get Signature

> **get** **length**(): `number`

The number of buffered items.

***

### value

#### Get Signature

> **get** **value**(): `T` \| `undefined`

The latest value sent, or the initial value before the first notification.
