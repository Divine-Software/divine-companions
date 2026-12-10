---
"@divine/synchronization": minor
---

Queues may now be closed. Writers are rejected at once, while readers may drain the remaining items. Queue waits can
also be cancelled with an `AbortSignal`.

`pushOrWait()` and `shiftOrWait()` accept a timeout in milliseconds or an options object with `timeout` and/or `signal`.
The exported `WaitOptions` and `UntimedWaitOptions` types describe these options.
