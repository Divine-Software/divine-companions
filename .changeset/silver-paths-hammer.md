---
"@divine/synchronization": minor

---

Added Fiber/FiberLocal and made cancellable primitives fiber-aware.

Waiting primitives now automatically cancel when the current fiber is aborted,
unless overridden or disabled with `{ signal: null }`. Supports both Node's
`AsyncLocalStorage` and `Zone.js` in browsers.
