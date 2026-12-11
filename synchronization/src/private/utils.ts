import type { WaitOptions } from '../condition';

export const Symbol_dispose: typeof Symbol.dispose = Symbol.dispose ?? Symbol.for('Symbol.dispose');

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

export function waitOptions(options: number | WaitOptions | undefined): WaitOptions {
    return typeof options === 'object' && options !== null ? options : { timeout: options };
}
