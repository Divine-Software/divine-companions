import { Symbol_dispose } from './private/disposable';

interface Closable {
    /** Closes the value synchronously. It must tolerate another call after closing. */
    close(reason?: unknown): void;
}

/** @internal */
interface Entry<V> {
    value: V;
    users: number;
}

/**
 * Shares one closable value among overlapping callbacks for the same key.
 *
 * The pool creates a value on demand and closes it when the last callback using it settles, even on failure.
 * It does not cache idle values or serialize callbacks. Do not retain the value or use it outside the callback.
 *
 * @template K  The type of the keys used to share values.
 * @template V  The type of the closable value shared by callbacks for a key.
 *
 * @example
 * Serialize work for each account without blocking work for other accounts:
 *
 * ```ts
 * import { KeyedPool, Mutex } from '@divine/synchronization';
 *
 * const locks = new KeyedPool((_accountId: string) => new Mutex());
 *
 * function runForAccount<T>(accountId: string, work: () => Promise<T>): Promise<T> {
 *     return locks.with(accountId, async (mutex) => {
 *         using _lock = await mutex.acquire();
 *         return await work();
 *     });
 * }
 * ```
 *
 * @example
 * Share an abort signal among overlapping requests to the same origin:
 *
 * ```ts
 * import { KeyedPool } from '@divine/synchronization';
 *
 * const requests = new KeyedPool((_origin: string) => {
 *     const controller = new AbortController();
 *     return { signal: controller.signal, close: (reason?: unknown) => controller.abort(reason) };
 * });
 *
 * function fetchText(url: URL): Promise<string> {
 *     return requests.with(url.origin, async ({ signal }) => {
 *         const response = await fetch(url, { signal });
 *         if (!response.ok) {
 *             throw new Error(`HTTP ${response.status}`);
 *         }
 *
 *         return response.text();
 *     });
 * }
 *
 * // Call requests.close() at shutdown to abort in-flight requests.
 * ```
 */
export class KeyedPool<K, V extends Closable> {
    private _entries = new Map<K, Entry<V>>();
    private _closed: unknown | undefined;

    /**
     * Creates a pool without creating any values.
     *
     * @param _factory  Synchronously creates a fresh value for a key on demand. The pool owns and closes the value.
     */
    constructor(private _factory: (key: K) => V) {}

    /** The number of keys with at least one active callback, including callbacks still settling after closure. */
    get size(): number {
        return this._entries.size;
    }

    /** Whether the pool has been closed to new callbacks. */
    get closed(): boolean {
        return this._closed !== undefined;
    }

    /** Throws the close reason if the pool has been closed. */
    throwIfClosed(): void {
        if (this.closed) {
            throw this._closed;
        }
    }

    /**
     * Rejects new calls to {@link KeyedPool.with | with} and closes active values without waiting for callbacks.
     *
     * Closing a value may interrupt work using it, but the pool does not cancel callbacks itself. The last callback
     * still closes its value when it settles, so values must tolerate being closed again.
     *
     * @param  reason     Passed to active values and used to reject subsequent calls to `with`.
     *                    Defaults to an `InvalidStateError` DOM exception.
     * @throws {unknown}  If an active value's `close` throws.
     */
    close(reason: unknown = new DOMException('KeyedPool is closed', 'InvalidStateError')): void {
        if (this.closed) {
            return;
        }

        this._closed = reason;

        for (const entry of this._entries.values()) {
            entry.value.close(reason);
        }
    }

    /** Closes the pool with the default close reason. */
    [Symbol_dispose](): void {
        this.close();
    }

    /**
     * Runs a callback with the value for a key, creating the value if no callback is using it yet.
     *
     * @template T          The resolved type of the callback's result.
     * @param    key        The key used to look up or create the value.
     * @param    callback   Uses the value. Return or await all work that depends on it before the callback settles.
     * @throws   {unknown}  Rejects with the close reason if the pool is closed, or with an error from the factory,
     *                      callback, or value cleanup.
     * @returns             A promise that resolves to the callback's result after releasing its use of the value.
     */
    async with<T>(key: K, callback: (value: V) => T | PromiseLike<T>): Promise<T> {
        this.throwIfClosed();

        let entry = this._entries.get(key);

        if (!entry) {
            entry = { value: this._factory(key), users: 0 };
            this._entries.set(key, entry);
        }

        ++entry.users;

        try {
            return await callback(entry.value);
        } finally {
            if (--entry.users === 0) {
                this._entries.delete(key);
                entry.value.close();
            }
        }
    }
}
