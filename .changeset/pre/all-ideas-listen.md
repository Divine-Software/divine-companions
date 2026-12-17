---
"@divine/synchronization": patch

---

Reject Lightswitch.unlock() while lockers are still waiting.

Track pending waiters and active holders separately in `Lightswitch` so calling
`unlock()` before `lock()` has acquired the underlying semaphore throws a
`RangeError` instead of signalling a permit the lightswitch does not yet hold.
