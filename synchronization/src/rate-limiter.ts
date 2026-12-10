import { Condition, type WaitOptions } from './condition';
import { Symbol_dispose } from './private/disposable';
import { waitOptions } from './private/options';

/**
 * Configures one continuously refilled token bucket per key.
 *
 * Both fields and their product must be positive safe integers.
 */
export interface RateLimitRule {
    /** Maximum burst in units, and the number of units replenished over one {@link RateLimitRule.period | period}. */
    limit: number;

    /** Refill period in milliseconds. */
    period: number;
}

/**
 * Returns quota from a successful charge when called. Calling it is optional and has an effect at most once.
 *
 * A refund does not credit a bucket that has since fully refilled or a key whose entry was removed, such as by a
 * reset or by closing the limiter.
 */
export type RateLimitRefund = () => void;

/** @internal */
interface State<K> {
    rules:     ReadonlyArray<RateLimitRule>;
    entries:   Map<K, Entry>;
    capacity:  number;
    condition: Condition;
}

/** @internal */
interface Entry {
    updated: number;
    buckets: Array<Bucket | undefined>;
}

/** @internal */
interface Bucket {
    debt: number;
}

function getOrCreateEntry<K>(entries: Map<K, Entry>, key: K, updated: number): Entry {
    let entry = entries.get(key);

    if (!entry) {
        entry = { updated, buckets: [] };
        entries.set(key, entry);
    }

    return entry;
}

// Debt is stored in hit-milliseconds: a charge adds cost × period and it drains by limit per millisecond,
// so debt / limit is a time in milliseconds without rounding fractional refill rates.
function debt(entry: Entry, index: number, limit: number, now: number): number {
    return Math.max(0, (entry.buckets[index]?.debt ?? 0) - (now - entry.updated) * limit);
}

/** Milliseconds until every bucket has room for `cost`, or has fully refilled if `cost` is omitted. */
function waitingTime(entry: Entry, rules: ReadonlyArray<RateLimitRule>, now: number, cost?: number): number {
    return Math.max(0, ...rules.map(({ limit, period }, i) =>
        (debt(entry, i, limit, now) - (limit - (cost ?? limit)) * period) / limit));
}

/**
 * Limits how fast work can start, independently for each key in this instance.
 *
 * Each key starts with a full bucket for every rule. Buckets refill continuously, not at fixed intervals. A charge
 * consumes quota from all of the key's buckets or none of them.
 *
 * At most `capacity` keys are tracked. Fully refilled entries are reclaimed periodically and when checking whether
 * a new key can be admitted. If the limiter is full and no entry can be reclaimed, new keys cannot take quota yet.
 * Quota is local to this instance and is not shared across processes. Close or dispose the limiter when it is no
 * longer needed to stop the periodic sweep.
 *
 * @template K The type of the keys used to track quota.
 *
 * @example
 * Allow up to five requests per client in a burst, replenishing five units per second:
 *
 * ```ts
 * import { RateLimiter } from '@divine/synchronization';
 *
 * const limiter = new RateLimiter({ limit: 5, period: 1_000 }, 10_000);
 *
 * function allowRequest(clientId: string): boolean {
 *     return limiter.limit(clientId).take() !== undefined;
 * }
 *
 * // Keep the limiter across requests; call limiter.close() at shutdown.
 * ```
 *
 * @example
 * Apply both a burst and a sustained rate limit. Wait briefly for a two-unit charge and refund it if no work was queued:
 *
 * ```ts
 * import { RateLimiter } from '@divine/synchronization';
 *
 * const limiter = new RateLimiter([
 *     { limit: 10, period: 1_000  },
 *     { limit: 60, period: 60_000 },
 * ]);
 *
 * async function enqueue(accountId: string, tryEnqueue: () => boolean, signal?: AbortSignal): Promise<boolean> {
 *     const refund = await limiter.limit(accountId, 2).wait({ timeout: 250, signal });
 *
 *     if (!refund) {
 *         return false;
 *     } else if (!tryEnqueue()) {
 *         refund();
 *         return false;
 *     }
 *
 *     return true;
 * }
 * ```
 *
 * @see [Token bucket](https://en.wikipedia.org/wiki/Token_bucket) on Wikipedia. Internally, quota is tracked as debt
 *      rather than tokens, as in the equivalent [leaky bucket as a meter](https://en.wikipedia.org/wiki/Leaky_bucket#As_a_meter).
 */
export class RateLimiter<K = string> {
    private _state: State<K>;
    private _sweepTimer: ReturnType<typeof setInterval>;

    /**
     * Creates a limiter.
     *
     * @param  rules         One rule or a nonempty array of rules. Every rule applies to every key.
     * @param  capacity      Maximum number of tracked keys. Defaults to `Number.MAX_SAFE_INTEGER`.
     * @throws {RangeError}  If the rules are empty or invalid, or capacity is not a positive safe integer.
     */
    constructor(rules: RateLimitRule | readonly RateLimitRule[], capacity = Number.MAX_SAFE_INTEGER) {
        rules = Array.isArray(rules) ? rules : [rules];

        if (!rules.length || rules.some(({ limit, period }) =>
            !Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(period) || period < 1 ||
            !Number.isSafeInteger(limit * period))) {
            throw new RangeError('Rate limits must have positive safe integer limits and periods with a safe integer product');
        }

        if (!Number.isSafeInteger(capacity) || capacity < 1) {
            throw new RangeError('Capacity must be a positive safe integer');
        }

        this._state = {
            rules:     rules.map(({ limit, period }) => ({ limit, period })),
            entries:   new Map(),
            capacity,
            condition: new Condition(),
        };

        this._sweepTimer = setInterval(() => this._sweep(), 60_000);
        this._sweepTimer.unref?.();
    }

    /** Whether the limiter has been closed. */
    get closed(): boolean {
        return this._state.condition.closed;
    }

    /** Throws the close reason if the limiter has been closed. */
    throwIfClosed(): void {
        this._state.condition.throwIfClosed();
    }

    /**
     * Stops the periodic sweep, clears tracked quota, and rejects pending waits.
     *
     * @param reason  The reason used to reject waits and fail subsequent operations that require an open limiter.
     *                Defaults to an `InvalidStateError` DOM exception.
     */
    close(reason: unknown = new DOMException('RateLimiter is closed', 'InvalidStateError')): void {
        clearInterval(this._sweepTimer);
        this._state.condition.close(reason);
        this._state.entries.clear();
    }

    /** Closes the limiter with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Creates a reusable handle without consuming quota or tracking the key. Handles for the same key share quota.
     *
     * @param  key           The key whose quota the handle uses.
     * @param  cost          Units consumed by each successful charge. Defaults to one.
     * @throws {unknown}     The close reason if the limiter is closed.
     * @throws {RangeError}  If cost is not a positive safe integer.
     * @returns              A handle bound to the key and cost. A cost above any rule's limit can never be charged.
     */
    limit(key: K, cost = 1): RateLimit<K> {
        this.throwIfClosed();

        return new RateLimit(this._state, key, cost);
    }

    /**
     * Keeps only the tracked entries for which `keep` returns `true`, as if {@link RateLimit.reset | reset} were called
     * for each removed key. Removed keys lose their debt and outstanding refunds; waiters are woken so they can retry.
     *
     * Only tracked keys are visited, including ones that have refilled but not yet been reclaimed. Removing a key that
     * still owes quota forgives its debt, so evict by `refilledIn` to bound how much quota is forgiven. Use
     * {@link RateLimiter.limit | limit} in the predicate for cost-specific state such as `waitingTime` or `remaining`.
     *
     * @example
     * Make room by evicting keys that would be fully refilled within two seconds anyway:
     *
     * ```ts
     * limiter.retain(([_key, refilledIn]) => refilledIn > 2_000);
     * ```
     *
     * @param  keep       Receives a `[key, refilledIn]` entry, where `refilledIn` is the number of milliseconds until all
     *                    the key's buckets are full, and returns `true` to keep the entry or `false` to remove it.
     * @throws {unknown}  The close reason if the limiter is closed.
     * @returns           The number of removed entries.
     */
    retain(keep: (entry: [key: K, refilledIn: number]) => boolean): number {
        this.throwIfClosed();

        const { rules, entries, condition } = this._state;
        const now = performance.now();
        let removed = 0;

        for (const [key, entry] of [...entries]) {
            // Skip entries that the predicate removed or replaced
            if (entries.get(key) === entry && !keep([key, waitingTime(entry, rules, now)])) {
                entries.delete(key);
                ++removed;
            }
        }

        if (removed) {
            condition.notifyAll();
        }

        return removed;
    }

    private _sweep(): void {
        const { rules, entries } = this._state;
        const now = performance.now();

        for (const [key, entry] of entries) {
            if (waitingTime(entry, rules, now) === 0) {
                entries.delete(key);
            }
        }
    }
}

/** A reusable handle for taking or waiting for quota at a particular key and cost. */
class RateLimit<K> {
    /** @internal */
    constructor(private _state: State<K>, private _key: K, private _cost: number) {
        if (!Number.isSafeInteger(_cost) || _cost < 1) {
            throw new RangeError('Charge cost must be a positive safe integer');
        }
    }

    /**
     * Estimated milliseconds until a charge can be taken, assuming no further charges or refunds.
     *
     * `0` means a charge can be taken now; `Infinity` means the limiter is closed or the cost exceeds a rule's limit.
     * Checking does not reserve quota.
     */
    get waitingTime(): number {
        if (this._state.condition.closed) {
            return Infinity;
        } else {
            return this._waitingTime(performance.now());
        }
    }

    /** Number of additional charges at this handle's cost that can be taken immediately, or `0` if closed. */
    get remaining(): number {
        const entry = this._state.entries.get(this._key);
        const tsNow = performance.now();

        if (entry) {
            return Math.min(...this._state.rules.map(({ limit, period }, i) =>
                Math.floor(Math.max(0, limit - debt(entry, i, limit, tsNow) / period) / this._cost)));
        } else if (this.waitingTime !== 0) {
            return 0;
        } else {
            return Math.min(...this._state.rules.map(({ limit }) => Math.floor(limit / this._cost)));
        }
    }

    /**
     * Attempts an immediate charge without waiting.
     *
     * @throws {unknown}  The close reason if the limiter is closed.
     * @returns           A refund function if charged, or `undefined` if quota or a slot for the key is unavailable.
     */
    take(): RateLimitRefund | undefined {
        this._state.condition.throwIfClosed();

        const now = performance.now();
        return this._waitingTime(now) === 0 ? this._take(now) : undefined;
    }

    /**
     * Attempts to charge immediately, then waits and retries if quota or a slot for the key is unavailable.
     *
     * Waiting does not reserve quota or guarantee first-in, first-out ordering.
     *
     * @param  options       A timeout in milliseconds or {@link WaitOptions} with an optional timeout and abort signal.
     *                       By default there is no timeout; a timeout of `0` only tries an immediate charge.
     * @throws {unknown}     The abort reason if the signal is aborted, or the close reason if the limiter is or becomes
     *                       closed while waiting. These errors reject the promise.
     * @throws {RangeError}  If the timeout is negative or `NaN`.
     * @returns              A promise that resolves to a refund function if charged, or to `undefined` if the wait
     *                       times out without a charge or the cost exceeds a rule's limit.
     */
    async wait(options?: number | WaitOptions): Promise<RateLimitRefund | undefined> {
        this._state.condition.throwIfClosed();

        const { timeout, signal } = waitOptions(options);
        signal?.throwIfAborted();

        if (timeout !== undefined && !(timeout >= 0)) {
            throw new RangeError('Timeout must be non-negative');
        }

        const expires = performance.now() + (timeout ?? Infinity);

        while (true) {
            this._state.condition.throwIfClosed();
            signal?.throwIfAborted();

            const tsNow = performance.now();
            const delay = this._waitingTime(tsNow);

            if (delay === 0) {
                return this._take(tsNow);
            } else if (delay === Infinity || tsNow >= expires) {
                return undefined;
            }

            await this._state.condition.wait({ timeout: Math.min(Math.ceil(delay), Math.ceil(expires - tsNow), 2 ** 31 - 1), signal });
        }
    }

    /**
     * Removes the tracked entry for this key, if any, clearing debt across every rule and handle. Removing an entry
     * invalidates its outstanding refunds and wakes waiters so they can retry.
     *
     * @throws {unknown}  The close reason if the limiter is closed.
     */
    reset(): void {
        this._state.condition.throwIfClosed();

        if (this._state.entries.delete(this._key)) {
            this._state.condition.notifyAll();
        }
    }

    private _waitingTime(now: number): number {
        const { rules, entries, capacity } = this._state;
        const entry = entries.get(this._key);

        if (rules.some(rule => this._cost > rule.limit)) {
            return Infinity;
        } else if (entry) {
            return waitingTime(entry, rules, now, this._cost);
        } else if (entries.size < capacity) {
            return 0;
        } else {
            let earliest = Infinity;

            for (const [key, entry] of entries) {
                const delay = waitingTime(entry, rules, now);

                if (delay === 0) {
                    entries.delete(key);
                }

                earliest = Math.min(earliest, delay);
            }

            return earliest;
        }
    }

    private _take(now: number): RateLimitRefund {
        const { rules, entries, condition } = this._state;
        const  entry = getOrCreateEntry(entries, this._key, now);
        let refunded = false;

        this._updateDebt(entry, now);

        const buckets = rules.map(({ period }, i) => {
            const bucket = entry.buckets[i] ??= { debt: 0 };
            bucket.debt += this._cost * period;
            return bucket;
        });

        return () => {
            if (refunded || entries.get(this._key) !== entry) {
                return;
            } else {
                refunded = true;
            }

            this._updateDebt(entry, performance.now());

            rules.forEach((rule, i) => {
                const bucket = entry.buckets[i];

                // A bucket that drained is replaced, so a late refund cannot credit newer charges
                if (bucket && bucket === buckets[i]) {
                    bucket.debt = Math.max(0, bucket.debt - this._cost * rule.period);

                    if (bucket.debt === 0) {
                        entry.buckets[i] = undefined;
                    }
                }
            });

            if (entry.buckets.every((bucket) => bucket === undefined)) {
                entries.delete(this._key);
            }

            condition.notifyAll();
        };
    }

    private _updateDebt(entry: Entry, now: number): void {
        this._state.rules.forEach((rule, i) => {
            const bucket = entry.buckets[i];

            if (bucket) {
                bucket.debt = debt(entry, i, rule.limit, now);

                if (bucket.debt === 0) {
                    entry.buckets[i] = undefined;
                }
            }
        });

        entry.updated = now;
    }
}
