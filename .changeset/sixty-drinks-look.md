---
"@divine/synchronization": minor
---

Add `KeyedPool` for sharing closable values across concurrent callbacks, and `RateLimiter` for per-key, multi-rule quota
with weighted charges, waiting, refunds, and selective cleanup with `retain(([key, refilledIn]) => ...)`.
