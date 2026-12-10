import { Semaphore } from './semaphore'
import { createDisposable, Symbol_dispose } from './private/disposable'

export class Barrier {
    private _counter = 0;
    private _callers = 0;
    private _turnslide1 = new Semaphore(0);
    private _turnslide2 = new Semaphore(0);

    constructor(private _parties: number) {
        if (!Number.isSafeInteger(_parties) || _parties < 1) {
            throw new RangeError('Barrier parties must be a positive safe integer');
        }
    }

    get closed(): boolean {
        return this._turnslide1.closed;
    }

    throwIfClosed(): void {
        this._turnslide1.throwIfClosed();
    }

    close(reason: unknown = new DOMException('Barrier is closed', 'InvalidStateError')): void {
        this._turnslide1.close(reason);
        this._turnslide2.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    async phase1(): Promise<void> {
        this.throwIfClosed();

        if (this._callers >= this._parties) {
            throw new RangeError('Too many callers entered the barrier');
        }

        ++this._callers;

        if (++this._counter === this._parties) {
            for (let i = 0; i < this._parties; ++i) {
                this._turnslide1.signal();
            }
        }

        await this._turnslide1.wait()
    }

    async phase2(): Promise<void> {
        this.throwIfClosed();

        if (--this._counter === 0) {
            this._callers = 0;

            for (let i = 0; i < this._parties; ++i) {
                this._turnslide2.signal();
            }
        }

        await this._turnslide2.wait();
    }

    async wait(): Promise<void> {
        await this.phase1();
        await this.phase2();
    }
}

export class Lightswitch {
    private _counter = 0;
    private _acquisition: Promise<true> | undefined;

    constructor(private _semaphore: Semaphore) {
        // All done
    }

    async lock(): Promise<void> {
        // Don't let new lockers join an acquisition that succeeded before the semaphore was closed
        this._semaphore.throwIfClosed();

        this._acquisition ??= this._semaphore.wait();
        ++this._counter;

        try {
            await this._acquisition;
        } catch (err) {
            if (--this._counter === 0) {
                this._acquisition = undefined;
            }

            throw err;
        }
    }

    async acquire(): Promise<Disposable> {
        await this.lock();
        return createDisposable(() => this.unlock());
    }

    unlock(): void {
        if (this._counter === 0) {
            throw new RangeError(`Calling unlock() without a previous lock() is not allowed`);
        }

        if (--this._counter === 0) {
            this._acquisition = undefined;
            this._semaphore.signal();
        }
    }
}

export class ReadWriteLock {
    private _turnslide = new Semaphore(1);
    private _roomEmpty = new Semaphore(1);
    private _readSwitch: Lightswitch;

    constructor() {
        this._readSwitch = new Lightswitch(this._roomEmpty);
    }

    get closed(): boolean {
        return this._turnslide.closed;
    }

    throwIfClosed(): void {
        this._turnslide.throwIfClosed();
    }

    close(reason: unknown = new DOMException('ReadWriteLock is closed', 'InvalidStateError')): void {
        this._turnslide.close(reason);
        this._roomEmpty.close(reason);
    }

    [Symbol_dispose](): void {
        this.close();
    }

    async acquireWriter(): Promise<Disposable> {
        await this._turnslide.wait();
        await this._roomEmpty.wait();
        this._turnslide.signal();

        return createDisposable(() => this._roomEmpty.signal());
    }

    async acquireReader(): Promise<Disposable> {
        await this._turnslide.wait();
        this._turnslide.signal();
        await this._readSwitch.lock();

        return createDisposable(() => this._readSwitch.unlock());
    }

    async protectWriter<T>(func: () => Promise<T> | T): Promise<T> {
        const guard = await this.acquireWriter();

        try {
            return await func();
        } finally {
            guard[Symbol_dispose]();
        }
    }

    async protectReader<T>(func: () => Promise<T> | T): Promise<T> {
        const guard = await this.acquireReader();

        try {
            return await func();
        } finally {
            guard[Symbol_dispose]();
        }
    }
}
