import { Condition, FairCondition, type UntimedWaitOptions, type WaitOptions } from './condition';
import { createDisposable, Symbol_dispose } from './private/disposable';
import { waitOptions } from './private/options';

export class Semaphore {
    private _cond = new Condition();

    constructor(private _value: number) {
        if (!Number.isSafeInteger(_value) || _value < 0) {
            throw new RangeError('Initial semaphore count must be a non-negative safe integer');
        }
    }

    get value(): number {
        return this._value;
    }

    get closed(): boolean {
        return this._cond.closed;
    }

    throwIfClosed(): void {
        this._cond.throwIfClosed();
    }

    close(reason: unknown = new DOMException('Semaphore is closed', 'InvalidStateError')): void {
        this._cond.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    async protect<T>(func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        await this.wait({ signal: options?.signal });

        try {
            return await func();
        } finally {
            this.signal();
        }
    }

    take(): boolean {
        this.throwIfClosed();

        if (this._value > 0) {
            --this._value;
            return true;
        }
        else {
            return false;
        }
    }

    wait(options?: UntimedWaitOptions): Promise<true>;
    wait(timeout: number | WaitOptions | undefined): Promise<boolean>;
    async wait(timeout?: number | WaitOptions): Promise<boolean> {
        this.throwIfClosed();
        waitOptions(timeout).signal?.throwIfAborted();

        if (--this._value < 0) {
            try {
                if (!await this._cond.wait(timeout)) {
                    ++this._value; // Undo
                    return false;
                }
            } catch (err) {
                ++this._value; // Undo
                throw err;
            }
        }

        return true;
    }

    acquire(options?: UntimedWaitOptions): Promise<Disposable>;
    acquire(timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    async acquire(timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return await this.wait(timeout)
            ? createDisposable(() => this.signal())
            : undefined;
    }

    signal(): void {
        if (++this._value <= 0) {
            this._cond.notify();
        }
    }
}

export class Mutex {
    private _semaphore = new Semaphore(1);

    get closed(): boolean {
        return this._semaphore.closed;
    }

    throwIfClosed(): void {
        this._semaphore.throwIfClosed();
    }

    close(reason: unknown = new DOMException('Mutex is closed', 'InvalidStateError')): void {
        this._semaphore.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    protect<T>(func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        return this._semaphore.protect(func, options);
    }

    tryLock(): boolean {
        return this._semaphore.take();
    }

    lock(options?: UntimedWaitOptions): Promise<true>;
    lock(timeout: number | WaitOptions | undefined): Promise<boolean>;
    lock(timeout?: number | WaitOptions): Promise<boolean> {
        return this._semaphore.wait(timeout);
    }

    acquire(options?: UntimedWaitOptions): Promise<Disposable>;
    acquire(timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    acquire(timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return this._semaphore.acquire(timeout);
    }

    unlock(): void {
        if (this._semaphore.value > 0) {
            throw new RangeError(`Calling unlock() without a previous lock() is not allowed`);
        }

        return this._semaphore.signal();
    }
}

export class FairSemaphore {
    private _cond = new FairCondition();

    constructor(private _value: number) {
        if (!Number.isSafeInteger(_value) || _value < 0) {
            throw new RangeError('Initial semaphore count must be a non-negative safe integer');
        }
    }

    get value(): number {
        return this._value;
    }

    get closed(): boolean {
        return this._cond.closed;
    }

    throwIfClosed(): void {
        this._cond.throwIfClosed();
    }

    close(reason: unknown = new DOMException('FairSemaphore is closed', 'InvalidStateError')): void {
        this._cond.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    async protect<T>(id: string, func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        await this.wait(id, { signal: options?.signal });

        try {
            return await func();
        } finally {
            this.signal();
        }
    }

    take(): boolean {
        this.throwIfClosed();

        if (this._value > 0) {
            --this._value;
            return true;
        }
        else {
            return false;
        }
    }

    wait(id: string, options?: UntimedWaitOptions): Promise<true>;
    wait(id: string, timeout: number | WaitOptions | undefined): Promise<boolean>;
    async wait(id: string, timeout?: number | WaitOptions): Promise<boolean> {
        this.throwIfClosed();
        waitOptions(timeout).signal?.throwIfAborted();

        if (--this._value < 0) {
            try {
                if (!await this._cond.wait(id, timeout)) {
                    ++this._value; // Undo
                    return false;
                }
            } catch (err) {
                ++this._value; // Undo
                throw err;
            }
        }

        return true;
    }

    acquire(id: string, options?: UntimedWaitOptions): Promise<Disposable>;
    acquire(id: string, timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    async acquire(id: string, timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return await this.wait(id, timeout)
            ? createDisposable(() => this.signal())
            : undefined;
    }

    signal(): void {
        if (++this._value <= 0) {
            this._cond.notify();
        }
    }
}

export class FairMutex {
    private _semaphore = new FairSemaphore(1);

    get closed(): boolean {
        return this._semaphore.closed;
    }

    throwIfClosed(): void {
        this._semaphore.throwIfClosed();
    }

    close(reason: unknown = new DOMException('FairMutex is closed', 'InvalidStateError')): void {
        this._semaphore.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    protect<T>(id: string, func: () => Promise<T> | T, options?: UntimedWaitOptions): Promise<T> {
        return this._semaphore.protect(id, func, options);
    }

    tryLock(): boolean {
        return this._semaphore.take();
    }

    lock(id: string, options?: UntimedWaitOptions): Promise<true>;
    lock(id: string, timeout: number | WaitOptions | undefined): Promise<boolean>;
    lock(id: string, timeout?: number | WaitOptions): Promise<boolean> {
        return this._semaphore.wait(id, timeout);
    }

    acquire(id: string, options?: UntimedWaitOptions): Promise<Disposable>;
    acquire(id: string, timeout: number | WaitOptions | undefined): Promise<Disposable | undefined>;
    acquire(id: string, timeout?: number | WaitOptions): Promise<Disposable | undefined> {
        return this._semaphore.acquire(id, timeout);
    }

    unlock(): void {
        if (this._semaphore.value > 0) {
            throw new RangeError(`Calling unlock() without a previous lock() is not allowed`);
        }

        return this._semaphore.signal();
    }
}
