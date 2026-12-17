import { expect } from '@std/expect';
import { describe, it } from 'node:test';
import { FairMutex, FairSemaphore, Mutex, Semaphore } from '../src/index.ts';
new FairSemaphore(1); new Semaphore(1);

function randomDelay(maxTimeout: number): Promise<void> {
    const timeout = Math.round(Math.random() * maxTimeout);

    return !timeout ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, timeout));
}

type lockCB = (mutex: Mutex | FairMutex, timeout?: number) => Promise<boolean>;
type protCB = (mutex: Mutex | FairMutex, cb: () => Promise<void>) => Promise<void>;

async function basicFunctions(mutex: Mutex | FairMutex , lock: lockCB) {
    lock(mutex);
    expect(mutex.tryLock()).toBe(false);
    expect(await lock(mutex, 100)).toBe(false);
    mutex.unlock();
    expect(mutex.tryLock()).toBe(true);
    expect(mutex.tryLock()).toBe(false);
    expect(await lock(mutex, 100)).toBe(false);
    mutex.unlock();
    expect(() => mutex.unlock()).toThrow(RangeError);
    expect(() => mutex.unlock()).toThrow(`Calling unlock() without a previous lock() is not allowed`);
}

async function stressTest(mutex: Mutex | FairMutex , lock: lockCB, protect: protCB) {
    const fibers     = [];
    const iterations = 1000;
    let   counter    = -1;

    await protect(mutex, async () => { counter = 0 });
    expect(counter).toBe(0);

    for (let i = 0; i < iterations; ++i) {
       await randomDelay(1);

        fibers.push(protect(mutex, async () => {
            const old = counter;
            await randomDelay(1);
            counter = old + 1;

        }));

        fibers.push((async () => {
            if (await lock(mutex, 10)) {
                mutex.unlock();
            }
        })());
    }

    await Promise.all(fibers);
    expect(counter).toBe(iterations);
}

describe('Mutex', () => {
    it('supports basic locking', async () => {
       await basicFunctions(new Mutex(), (mutex: any, timeout?: number) => (mutex as Mutex).lock(timeout));

       const mutex = new Mutex();
       const reason = new Error('closed');
       mutex.close(reason);
       expect(() => mutex.throwIfClosed()).toThrow(reason);
    });

    it('protects concurrent operations', { timeout: 15000 }, async () => {
        await stressTest(new Mutex(),
                         (mutex: any, timeout?: number) => (mutex as Mutex).lock(timeout),
                         (mutex: any, cb: () => Promise<void>) => (mutex as Mutex).protect(cb));
    });
});

describe('FairMutex', () => {
    it('accepts constructor as a contended flow ID', async () => {
        const mutex = new FairMutex();
        await mutex.lock('owner');
        const waiter = mutex.lock('constructor');

        mutex.unlock();
        expect(await waiter).toBe(true);
        mutex.unlock();
    });

    it('does not release the lock when protect fails to acquire', async () => {
        const mutex = new FairMutex();
        await mutex.lock('owner');
        let waiterAcquired = false;
        const waiter = mutex.lock('waiting').then(() => { waiterAcquired = true; });
        const controller = new AbortController();
        const failed = mutex.protect('aborted', () => {}, { signal: controller.signal });

        controller.abort(new TypeError('aborted'));
        await expect(failed).rejects.toThrow(TypeError);
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(waiterAcquired).toBe(false);

        mutex.unlock();
        await waiter;
        expect(waiterAcquired).toBe(true);
        mutex.unlock();
    });

    it('supports basic locking', async () => {
        await basicFunctions(new FairMutex(), (mutex: any, timeout?: number) => (mutex as FairMutex).lock('id', timeout));

        const mutex = new FairMutex();
        const reason = new Error('closed');
        mutex.close(reason);
        expect(() => mutex.throwIfClosed()).toThrow(reason);
    });

    it('protects concurrent operations', { timeout: 15000 }, async () => {
        await stressTest(new FairMutex(),
                         (mutex: any, timeout?: number) => (mutex as FairMutex).lock('id', timeout),
                         (mutex: any, cb: () => Promise<void>) => (mutex as FairMutex).protect('id', cb));
    });
});

for (const SemaphoreType of [Semaphore, FairSemaphore]) {
    describe(`${SemaphoreType.name} initial count`, () => {
        it('rejects invalid counts', () => {
            for (const count of [NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
                expect(() => new SemaphoreType(count)).toThrow(RangeError);
            }
        });

        it('accepts zero and starts without permits', () => {
            const semaphore = new SemaphoreType(0);
            expect(semaphore.take()).toBe(false);
            semaphore.signal();
            expect(semaphore.take()).toBe(true);
        });
    });
}

async function assertSemaphoreValue(semaphore: Semaphore | FairSemaphore, wait: () => Promise<unknown>) {
    expect(semaphore.value).toBe(1);
    expect(semaphore.take()).toBe(true);
    expect(semaphore.value).toBe(0);

    const waiter = wait();
    expect(semaphore.value).toBe(-1);
    semaphore.signal();
    await waiter;
    expect(semaphore.value).toBe(0);
}

describe('Semaphore value', () => {
    it('reflects available permits and waiting callers', async () => {
        const semaphore = new Semaphore(1);
        await assertSemaphoreValue(semaphore, () => semaphore.wait());
    });
});

describe('FairSemaphore value', () => {
    it('reflects available permits and waiting callers', async () => {
        const semaphore = new FairSemaphore(1);
        await assertSemaphoreValue(semaphore, () => semaphore.wait('id'));
    });
});

describe('FairSemaphore', () => {
    it('restores its count when a contended wait rejects', async () => {
        const semaphore = new FairSemaphore(1);
        await semaphore.wait('owner');
        const waiter = semaphore.wait('waiting');
        const controller = new AbortController();
        const rejected = semaphore.wait('aborted', { signal: controller.signal });

        controller.abort(new TypeError('aborted'));
        await expect(rejected).rejects.toThrow(TypeError);
        semaphore.signal();
        expect(await waiter).toBe(true);
        semaphore.signal();
        expect(await semaphore.wait('after', 100)).toBe(true);
    });
});

describe('Semaphore', () => {
    it('times out and wakes remaining waiters', async () => {
        const sema = new Semaphore(2);

        await sema.wait();
        await sema.wait();
        expect(await sema.wait(100)).toBe(false);

        const t1 = sema.wait(100);
        const w1 = sema.wait();
        expect(await t1).toBe(false);
        sema.signal(); // Wake w1
        await w1;

        const w2a = sema.wait();
        const t2  = sema.wait(100);
        const w2b = sema.wait();
        expect(await t2).toBe(false);
        sema.signal(); // Wake w2a
        sema.signal(); // Wake w2b
        await w2a;
        await w2b;
    });
});
for (const [name, create, wait, protect] of [
    ['Semaphore', (n: number) => new Semaphore(n),
     (s: any, opts?: any) => (s as Semaphore).wait(opts),
     (s: any, cb: () => unknown, opts?: any) => (s as Semaphore).protect(cb, opts)],
    ['FairSemaphore', (n: number) => new FairSemaphore(n),
     (s: any, opts?: any) => (s as FairSemaphore).wait('id', opts),
     (s: any, cb: () => unknown, opts?: any) => (s as FairSemaphore).protect('id', cb, opts)],
] as const) {
    describe(`${name} cancellation`, () => {
        it('does not take a free permit with an already aborted signal', async () => {
            const sema = create(1);

            await expect(wait(sema, { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
            expect(sema.take()).toBe(true);
        });

        it('restores its count when an abort rejects a waiter', async () => {
            const sema = create(0);
            const ac   = new AbortController();
            const waiter = wait(sema, { signal: ac.signal });

            ac.abort();
            await expect(waiter).rejects.toMatchObject({ name: 'AbortError' });
            sema.signal();
            expect(sema.take()).toBe(true);
            expect(sema.take()).toBe(false);
        });

        it('does not run protected code when aborted, and ignores timeouts', async () => {
            const sema = create(0);
            const ac   = new AbortController();
            let ran    = false;
            const prot = protect(sema, () => { ran = true; }, { signal: ac.signal, timeout: 0 });

            await new Promise((resolve) => setTimeout(resolve, 10));
            expect(ran).toBe(false);
            ac.abort();
            await expect(prot).rejects.toMatchObject({ name: 'AbortError' });
            expect(ran).toBe(false);
        });

        it('preserves permit when signal() runs in the same turn as abort()', async () => {
            const sema = create(1);
            const ac   = new AbortController();

            await wait(sema);
            const aborted = wait(sema, { signal: ac.signal });
            expect(sema.value).toBe(-1);

            ac.abort();
            expect(sema.value).toBe(0);
            sema.signal();
            expect(sema.value).toBe(1);

            const acquired = wait(sema, 50);
            await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
            expect(await acquired).toBe(true);
            expect(sema.value).toBe(0);
            sema.signal();
            expect(sema.take()).toBe(true);
        });

        it('rejects waiters and new acquisitions when closed, but allows releases', async () => {
            const sema   = create(1);
            await wait(sema);
            const waiter = wait(sema);

            sema.close();
            await expect(waiter).rejects.toThrow(`${name} is closed`);
            await expect(wait(sema)).rejects.toMatchObject({ name: 'InvalidStateError' });
            expect(() => sema.take()).toThrow(`${name} is closed`);
            expect(() => sema.signal()).not.toThrow();
            expect(sema.closed).toBe(true);
        });
    });
}

describe('Mutex cancellation', () => {
    it('can unlock after closing and rejects new locks', async () => {
        for (const [mutex, lock] of [
            [new Mutex(), (m: any, opts?: any) => (m as Mutex).lock(opts)],
            [new FairMutex(), (m: any, opts?: any) => (m as FairMutex).lock('id', opts)],
        ] as const) {
            const ac = new AbortController();
            await lock(mutex);
            const aborted = lock(mutex, { signal: ac.signal });

            ac.abort();
            await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
            mutex.close();
            expect(() => mutex.unlock()).not.toThrow();
            expect(() => mutex.unlock()).toThrow(RangeError);
            expect(() => mutex.tryLock()).toThrow(`${mutex.constructor.name} is closed`);
            await expect(lock(mutex)).rejects.toMatchObject({ name: 'InvalidStateError' });
        }
    });

    it('prevents lost wakeups and double unlocks when unlock() runs in the same turn as abort()', async () => {
        for (const [mutex, lock] of [
            [new Mutex(), (m: any, opts?: any) => (m as Mutex).lock(opts)],
            [new FairMutex(), (m: any, opts?: any) => (m as FairMutex).lock('id', opts)],
        ] as const) {
            const ac = new AbortController();
            await lock(mutex);
            const aborted = lock(mutex, { signal: ac.signal });

            ac.abort();
            mutex.unlock();
            expect(() => mutex.unlock()).toThrow(RangeError);
            expect(mutex.tryLock()).toBe(true);

            await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
            mutex.unlock();
            expect(await lock(mutex, 50)).toBe(true);
            mutex.unlock();
        }
    });
});
