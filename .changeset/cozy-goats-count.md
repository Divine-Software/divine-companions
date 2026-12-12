---
"@divine/synchronization": minor

---

Add accept predicate to queue shift() and shiftOrWait().

`DRRQueue.shift()`, `Queue.shift()`, `FairQueue.shift()`, and `shiftOrWait()`
(via `ShiftOptions` and `UntimedShiftOptions`) now accept an optional `accept`
predicate to discard unwanted items on dequeue without charging flow deficit and
wake blocked writers for freed slots. Also fixes fair signals, conditions,
semaphores, and mutexes so uncompacted aborted or timed-out waiters do not
consume flow quantum.
