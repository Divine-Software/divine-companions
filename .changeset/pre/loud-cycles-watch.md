---
"@divine/synchronization": minor

---

Allow generic flow IDs in DRRQueue and Fair* primitives.

`DRRQueue`, `DRRData`, and all `Fair*` primitives (`FairQueue`, `FairPubSub`,
`FairSignal`, `FairCondition`, `FairSemaphore`, `FairMutex`) now accept generic
flow ID types (`F = string`) instead of restricting flow IDs to strings.
