---
"@divine/synchronization": patch
---

Fix a Lightswitch acquisition race by sharing an in-progress semaphore acquisition between concurrent callers.
Calling `unlock()` without a matching `lock()` now throws a `RangeError`.
