---
"@divine/synchronization": minor

---

Added `retain()` to queues and pub/sub topics to remove buffered items that don’t match a predicate. It returns the
number of items or buffered deliveries removed.
