import { expect } from 'expect';
import { describe, it } from 'node:test';
import { FairSemaphore, FairMutex, Mutex, Semaphore } from '../src';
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

        await expect(mutex.protect(1 as any, () => {})).rejects.toThrow(TypeError);
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(waiterAcquired).toBe(false);

        mutex.unlock();
        await waiter;
        expect(waiterAcquired).toBe(true);
        mutex.unlock();
    });

    it('supports basic locking', async () => {
        await basicFunctions(new FairMutex(), (mutex: any, timeout?: number) => (mutex as FairMutex).lock('id', timeout));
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

describe('FairSemaphore', () => {
    it('restores its count when a contended wait rejects', async () => {
        const semaphore = new FairSemaphore(1);
        await semaphore.wait('owner');
        const waiter = semaphore.wait('waiting');

        await expect(semaphore.wait(1 as any)).rejects.toThrow(TypeError);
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