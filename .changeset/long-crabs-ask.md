---
"@divine/synchronization": major
---

No longer compile to ES5 or provide a prebuilt bundle. Previously exported implementation types are also removed from
their deep-import modules: `SignalBase` and `BackingQueue` from `condition`, and `BlockingQueue` from `queue`.
`DRRData` is no longer re-exported from `queue`; import it from the package root or `drr-queue` instead. Use the
supported package-root exports for public synchronization primitives. Subclassing `BlockingQueue` is no longer
supported; its write-wait hook also changed from a numeric timeout to `WaitOptions`.
