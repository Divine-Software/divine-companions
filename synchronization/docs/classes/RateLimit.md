# Class: RateLimit\<K\>

A reusable handle for taking or waiting for quota at a particular key and cost.

## Type Parameters

| Type Parameter |
| ------ |
| <a id="type-parameter-k"></a> `K` |

## Accessors

### remaining

#### Get Signature

```ts
get remaining(): number;
```

Number of additional charges at this handle's cost that can be taken immediately, or `0` if closed.

***

### waitingTime

#### Get Signature

```ts
get waitingTime(): number;
```

Estimated milliseconds until a charge can be taken, assuming no further charges or refunds.

`0` means a charge can be taken now; `Infinity` means the limiter is closed or the cost exceeds a rule's limit.
Checking does not reserve quota.

## Methods

### reset()

```ts
reset(): void;
```

Removes the tracked entry for this key, if any, clearing debt across every rule and handle. Removing an entry
invalidates its outstanding refunds and wakes waiters so they can retry.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if the limiter is closed. |

***

### take()

```ts
take(): RateLimitRefund | undefined;
```

Attempts an immediate charge without waiting.

#### Returns

[`RateLimitRefund`](../type-aliases/RateLimitRefund.md) \| `undefined`

A refund function if charged, or `undefined` if quota or a slot for the key is unavailable.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if the limiter is closed. |

***

### wait()

```ts
wait(options?): Promise<RateLimitRefund | undefined>;
```

Attempts to charge immediately, then waits and retries if quota or a slot for the key is unavailable.

Waiting does not reserve quota or guarantee first-in, first-out ordering.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | `number` \| [`WaitOptions`](../interfaces/WaitOptions.md) | A timeout in milliseconds or [WaitOptions](../interfaces/WaitOptions.md) with an optional timeout and abort signal. By default there is no timeout; a timeout of `0` only tries an immediate charge. |

#### Returns

`Promise`\<[`RateLimitRefund`](../type-aliases/RateLimitRefund.md) \| `undefined`\>

A promise that resolves to a refund function if charged, or to `undefined` if the wait
                      times out without a charge or the cost exceeds a rule's limit.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The abort reason if the signal is aborted, or the close reason if the limiter is or becomes closed while waiting. These errors reject the promise. |
| `RangeError` | If the timeout is negative or `NaN`. |
