---
"@divine/synchronization": minor
---

Queues may now be closed. Writers are rejected at once, while readers may drain the remaining items. Queue waits can
also be cancelled with an `AbortSignal`.
