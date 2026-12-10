# Type Alias: RateLimitRefund

```ts
type RateLimitRefund = () => void;
```

Returns quota from a successful charge when called. Calling it is optional and has an effect at most once.

A refund does not credit a bucket that has since fully refilled or a key whose entry was removed, such as by a
reset or by closing the limiter.
