---
"@divine/synchronization": patch
---

`Barrier` requires a positive safe-integer party count and rejects excess concurrent callers with a `RangeError`.
