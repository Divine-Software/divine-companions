import { expect } from '@std/expect';
import { describe, it } from 'node:test';
import {
    Barrier,
    Condition,
    FairCondition,
    FairMutex,
    FairPubSub,
    FairQueue,
    FairSemaphore,
    FairSignal,
    Lightswitch,
    Mutex,
    PubSub,
    Queue,
    ReadWriteLock,
    Semaphore,
    Signal,
} from '../src/index.ts';

describe('disposable primitives', () => {
    for (const [name, create] of [
        ['Signal', () => new Signal()],
        ['FairSignal', () => new FairSignal()],
        ['Condition', () => new Condition()],
        ['FairCondition', () => new FairCondition()],
        ['Queue', () => new Queue()],
        ['FairQueue', () => new FairQueue()],
        ['Semaphore', () => new Semaphore(1)],
        ['FairSemaphore', () => new FairSemaphore(1)],
        ['Mutex', () => new Mutex()],
        ['FairMutex', () => new FairMutex()],
        ['Barrier', () => new Barrier(1)],
        ['ReadWriteLock', () => new ReadWriteLock()],
        ['PubSub', () => new PubSub()],
        ['FairPubSub', () => new FairPubSub()],
    ] as const) {
        it(`${name} closes when disposed`, () => {
            const primitive = create();

            {
                using _primitive = primitive;
                expect(primitive.closed).toBe(false);
            }

            expect(primitive.closed).toBe(true);
        });
    }

    it('releases semaphore guards at scope exit and returns undefined on timeout', async () => {
        const semaphore = new Semaphore(1);

        {
            using _guard = await semaphore.acquire();
            expect(semaphore.take()).toBe(false);
        }

        expect(semaphore.take()).toBe(true);
        expect(await semaphore.acquire(0)).toBeUndefined();
        semaphore.signal();
    });

    it('does not release a semaphore permit twice when a guard is disposed repeatedly', async () => {
        const semaphore = new Semaphore(1);
        const guard = await semaphore.acquire();

        guard[Symbol.dispose]();
        guard[Symbol.dispose]();

        expect(semaphore.take()).toBe(true);
        expect(semaphore.take()).toBe(false);
    });

    it('releases fair semaphore guards at scope exit and returns undefined on timeout', async () => {
        const semaphore = new FairSemaphore(1);

        {
            using _guard = await semaphore.acquire('owner');
            expect(semaphore.take()).toBe(false);
        }

        expect(semaphore.take()).toBe(true);
        expect(await semaphore.acquire('waiter', 0)).toBeUndefined();
        semaphore.signal();
    });

    it('releases mutex guards at scope exit and returns undefined on timeout', async () => {
        const mutex = new Mutex();

        {
            using _guard = await mutex.acquire();
            expect(mutex.tryLock()).toBe(false);
        }

        expect(mutex.tryLock()).toBe(true);
        expect(await mutex.acquire(0)).toBeUndefined();
        mutex.unlock();
    });

    it('releases fair mutex guards at scope exit and returns undefined on timeout', async () => {
        const mutex = new FairMutex();

        {
            using _guard = await mutex.acquire('owner');
            expect(mutex.tryLock()).toBe(false);
        }

        expect(mutex.tryLock()).toBe(true);
        expect(await mutex.acquire('waiter', 0)).toBeUndefined();
        mutex.unlock();
    });

    it('releases a lightswitch guard at scope exit', async () => {
        const semaphore = new Semaphore(1);
        const lightswitch = new Lightswitch(semaphore);

        {
            using _guard = await lightswitch.acquire();
            expect(semaphore.take()).toBe(false);
        }

        expect(semaphore.take()).toBe(true);
        semaphore.signal();
    });

    it('releases read-write lock guards at scope exit', async () => {
        const lock = new ReadWriteLock();
        let readerAcquired = false;
        let pendingReader!: Promise<void>;

        {
            using _writer = await lock.acquireWriter();
            pendingReader = lock.acquireReader().then((guard) => {
                readerAcquired = true;
                guard[Symbol.dispose]();
            });

            await new Promise<void>((resolve) => setImmediate(resolve));
            expect(readerAcquired).toBe(false);
        }

        await pendingReader;
        expect(readerAcquired).toBe(true);
        using _writer = await lock.acquireWriter();
    });

    it('supports async disposal of PubSub subscriptions', async () => {
        const pubSub = new PubSub();
        const subscription = pubSub.subscribe();

        expect(pubSub.subscribers).toBe(1);
        await subscription[Symbol.asyncDispose]();
        expect(pubSub.subscribers).toBe(0);
    });
});
