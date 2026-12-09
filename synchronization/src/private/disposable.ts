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
