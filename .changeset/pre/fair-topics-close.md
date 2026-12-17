---
"@divine/synchronization": minor
---

PubSub topics can be closed, and publish/subscribe operations can be cancelled with an `AbortSignal`. Closing a topic
rejects blocked publishers but lets existing subscribers drain their buffered messages before their async iterators
complete normally.
