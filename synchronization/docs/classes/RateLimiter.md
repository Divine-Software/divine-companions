# Class: RateLimiter\<K\>

Limits how fast work can start, independently for each key in this instance.

Each key starts with a full bucket for every rule. Buckets refill continuously, not at fixed intervals. A charge
consumes quota from all of the key's buckets or none of them.

At most `capacity` keys are tracked. Fully refilled entries are reclaimed periodically and when checking whether
a new key can be admitted. If the limiter is full and no entry can be reclaimed, new keys cannot take quota yet.
Quota is local to this instance and is not shared across processes. Close or dispose the limiter when it is no
longer needed to stop the periodic sweep.

## Examples

Allow up to five requests per client in a burst, replenishing five units per second:

```ts
import { RateLimiter } from '@divine/synchronization';

const limiter = new RateLimiter({ limit: 5, period: 1_000 }, 10_000);

function allowRequest(clientId: string): boolean {
    return limiter.limit(clientId).take() !== undefined;
}

// Keep the limiter across requests; call limiter.close() at shutdown.
```

Apply both a burst and a sustained rate limit. Wait briefly for a two-unit charge and refund it if no work was queued:

```ts
import { RateLimiter } from '@divine/synchronization';

const limiter = new RateLimiter([
    { limit: 10, period: 1_000  },
    { limit: 60, period: 60_000 },
]);

async function enqueue(accountId: string, tryEnqueue: () => boolean, signal?: AbortSignal): Promise<boolean> {
    const refund = await limiter.limit(accountId, 2).wait({ timeout: 250, signal });

    if (!refund) {
        return false;
    } else if (!tryEnqueue()) {
        refund();
        return false;
    }

    return true;
}
```

## See

[Token bucket](https://en.wikipedia.org/wiki/Token_bucket) on Wikipedia. Internally, quota is tracked as debt
     rather than tokens, as in the equivalent [leaky bucket as a meter](https://en.wikipedia.org/wiki/Leaky_bucket#As_a_meter).

## Type Parameters

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-k"></a> `K` | `string` | The type of the keys used to track quota. |

## Constructors

### Constructor

```ts
new RateLimiter<K>(rules, capacity?): RateLimiter<K>;
```

Creates a limiter.

#### Parameters

| Parameter | Type | Default value | Description |
| ------ | ------ | ------ | ------ |
| `rules` | \| [`RateLimitRule`](../interfaces/RateLimitRule.md) \| readonly [`RateLimitRule`](../interfaces/RateLimitRule.md)[] | `undefined` | One rule or a nonempty array of rules. Every rule applies to every key. |
| `capacity?` | `number` | `Number.MAX_SAFE_INTEGER` | Maximum number of tracked keys. Defaults to `Number.MAX_SAFE_INTEGER`. |

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the rules are empty or invalid, or capacity is not a positive safe integer. |

## Accessors

### closed

#### Get Signature

```ts
get closed(): boolean;
```

Whether the limiter has been closed.

## Methods

### \[dispose\]()

```ts
[dispose](): void;
```

Closes the limiter with the default close reason.

***

### close()

```ts
close(reason?): void;
```

Stops the periodic sweep, clears tracked quota, and rejects pending waits.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The reason used to reject waits and fail subsequent operations that require an open limiter. Defaults to an `InvalidStateError` DOM exception. |

***

### limit()

```ts
limit(key, cost?): RateLimit<K>;
```

Creates a reusable handle without consuming quota or tracking the key. Handles for the same key share quota.

#### Parameters

| Parameter | Type | Default value | Description |
| ------ | ------ | ------ | ------ |
| `key` | `K` | `undefined` | The key whose quota the handle uses. |
| `cost?` | `number` | `1` | Units consumed by each successful charge. Defaults to one. |

#### Returns

[`RateLimit`](RateLimit.md)\<`K`\>

A handle bound to the key and cost. A cost above any rule's limit can never be charged.

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if the limiter is closed. |
| `RangeError` | If cost is not a positive safe integer. |

***

### retain()

```ts
retain(keep): number;
```

Keeps only the tracked entries for which `keep` returns `true`, as if [reset](RateLimit.md#reset) were called
for each removed key. Removed keys lose their debt and outstanding refunds; waiters are woken so they can retry.

Only tracked keys are visited, including ones that have refilled but not yet been reclaimed. Removing a key that
still owes quota forgives its debt, so evict by `refilledIn` to bound how much quota is forgiven. Use
[limit](#limit) in the predicate for cost-specific state such as `waitingTime` or `remaining`.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `keep` | (`entry`) => `boolean` | Receives a `[key, refilledIn]` entry, where `refilledIn` is the number of milliseconds until all the key's buckets are full, and returns `true` to keep the entry or `false` to remove it. |

#### Returns

`number`

The number of removed entries.

#### Example

Make room by evicting keys that would be fully refilled within two seconds anyway:

```ts
limiter.retain(([_key, refilledIn]) => refilledIn > 2_000);
```

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | The close reason if the limiter is closed. |

***

### throwIfClosed()

```ts
throwIfClosed(): void;
```

Throws the close reason if the limiter has been closed.
