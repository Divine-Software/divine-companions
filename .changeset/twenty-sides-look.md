---
"@divine/synchronization": patch
---

Queue and PubSub capacities, Barrier party counts, and semaphore initial values must be safe integers (with values
positive for capacities and party counts, and non-negative for semaphore counts). Invalid values throw `RangeError`.
