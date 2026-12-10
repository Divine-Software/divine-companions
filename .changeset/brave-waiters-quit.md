---
"@divine/synchronization": minor
---

Signals, conditions, semaphores and mutexes can now be closed. Their wait methods accept either a timeout in
milliseconds or an options object with `timeout` and/or `signal`; an aborted `AbortSignal` rejects the wait with its
reason.
