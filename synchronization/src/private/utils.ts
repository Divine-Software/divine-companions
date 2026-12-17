import type { WaitOptions } from '../condition.ts';

export const Symbol_dispose: typeof Symbol.dispose = Symbol.dispose ?? Symbol.for('Symbol.dispose');
export const Symbol_asyncDispose: typeof Symbol.asyncDispose = Symbol.asyncDispose ?? Symbol.for('Symbol.asyncDispose');

export function createDisposable(dispose: () => void): Disposable {
    let disposed = false;

    return {
        [Symbol_dispose]() {
            if (!disposed) {
                disposed = true;
                dispose();
            }
        },
    };
}

export function getOrInsert<K, V extends object>(map: Map<K, V>, key: K, create: (key: K) => V): V {
    let value = map.get(key);

    if (value === undefined) {
        map.set(key, value = create(key));
    }

    return value;
}

export function now(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

export function waitOptions(options: number | WaitOptions | undefined): WaitOptions {
    return typeof options === 'object' && options !== null ? options : { timeout: options };
}

/** @internal */
export type AbortSignalLike = Pick<AbortSignal, 'aborted' | 'reason' | 'throwIfAborted' | 'addEventListener' | 'removeEventListener'>;

export const currentSignal : {
    get?: () => AbortSignalLike | undefined;
} = {};

function signals(options: Pick<WaitOptions, 'signal' | 'fiberSignal'> | undefined): [AbortSignal | undefined, AbortSignalLike | undefined] {
    return [options?.signal, options?.fiberSignal !== false ? currentSignal.get?.() : undefined];
}

export function aborted(options: Pick<WaitOptions, 'signal' | 'fiberSignal'> | undefined): boolean {
    const [ abortSignal, fiberSignal ] = signals(options);

    return !!abortSignal?.aborted || !!fiberSignal?.aborted;
}

export function throwIfAborted(options: Pick<WaitOptions, 'signal' | 'fiberSignal'> | undefined): void {
    const [ abortSignal, fiberSignal ] = signals(options);

    abortSignal?.throwIfAborted();
    fiberSignal?.throwIfAborted();
}

export function onAborted(options: Pick<WaitOptions, 'signal' | 'fiberSignal'> | undefined, listener: (reason: unknown) => void): (() => void) | undefined {
    return onSignalAborted(listener, ...signals(options));
}

// Registers an abort listener; returns undefined without registering if no signals are given or any is already aborted.
export function onSignalAborted(listener: (reason: unknown) => void, ...signals: (AbortSignalLike | null | undefined)[]): (() => void) | undefined {
    const pending = signals.filter((signal): signal is AbortSignalLike => signal?.aborted === false);

    if (pending.length) {
        const active = pending.map((signal) => [signal, () => notify(signal.reason)] as const);
        const remove = () => active.forEach(([signal, fn]) => signal.removeEventListener('abort', fn));
        const notify = (reason: unknown) => {
            try {
                remove();
                listener(reason);
            } finally {
                listener = () => {}; // Only call listener once
            }
        };

        active.forEach(([signal, fn]) => signal.addEventListener('abort', fn));

        return remove;
    } else {
        return undefined;
    }
}
