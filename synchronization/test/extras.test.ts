import { expect } from '@std/expect';
import { describe, it } from 'node:test';
import { Barrier, Lightswitch, ReadWriteLock, Semaphore } from '../src/index.ts';

function sleep(timeout: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, timeout));
}

describe('Barrier', () => {
    it('requires a positive integer number of parties', () => {
        for (const parties of [0, -1, 1.5, NaN, Infinity]) {
            expect(() => new Barrier(parties)).toThrow(RangeError);
        }
    });

    it('releases all waiters when full', async () => {
        const barrier = new Barrier(10);
        const fibers = [];
        let counter = 0;

        for (let i = 0; i < 9; ++i) {
            fibers.push((async () => {
                counter += 1;
                await barrier.wait();
                counter += 10;
            })());
        }

        await Promise.race([sleep(100)].concat(fibers));
        expect(counter).toBe(9);
        await barrier.wait(); // Release barrier
        await Promise.all(fibers);
        expect(counter).toBe(99);
    });

    it('rejects extra arrivals until the current generation completes', async () => {
        const barrier = new Barrier(2);
        const firstPhase1 = barrier.phase1();
        const secondPhase1 = barrier.phase1();
        await Promise.all([firstPhase1, secondPhase1]);

        const firstPhase2 = barrier.phase2();
        await expect(barrier.phase1()).rejects.toThrow(RangeError);

        const secondPhase2 = barrier.phase2();
        await Promise.all([firstPhase2, secondPhase2]);

        await Promise.all([barrier.wait(), barrier.wait()]);
    });

    it('rejects current and future waiters when closed', async () => {
        const barrier = new Barrier(2);
        const reason = new Error('barrier shutdown');
        const first = barrier.wait();

        barrier.close(reason);

        expect(barrier.closed).toBe(true);
        await expect(first).rejects.toBe(reason);
        await expect(barrier.wait()).rejects.toBe(reason);
        await expect(barrier.phase1()).rejects.toBe(reason);
        await expect(barrier.phase2()).rejects.toBe(reason);
    });

    it('rejects callers waiting at the second phase when closed', async () => {
        const barrier = new Barrier(2);
        await Promise.all([barrier.phase1(), barrier.phase1()]);
        const first = barrier.phase2();
        const reason = new Error('barrier shutdown');

        barrier.close(reason);

        await expect(first).rejects.toBe(reason);
        await expect(barrier.phase2()).rejects.toBe(reason);
    });
});

describe('Lightswitch', () => {
    it('holds the semaphore until the last unlock', async () => {
        const semaphore   = new Semaphore(1);
        const lightswitch = new Lightswitch(semaphore);

        expect(await semaphore.wait(100)).toBe(true);
        semaphore.signal();

        await lightswitch.lock();
        expect(await semaphore.wait(100)).toBe(false);

        await lightswitch.lock();
        expect(await semaphore.wait(100)).toBe(false);

        lightswitch.unlock();
        expect(await semaphore.wait(100)).toBe(false);

        lightswitch.unlock();
        expect(await semaphore.wait(100)).toBe(true);
    });

    it('blocks every locker until the semaphore is acquired', async () => {
        const semaphore = new Semaphore(1);
        const lightswitch = new Lightswitch(semaphore);
        const entered: number[] = [];

        await semaphore.wait();
        const first = lightswitch.lock().then(() => { entered.push(1); });
        const second = lightswitch.lock().then(() => { entered.push(2); });

        await new Promise<void>((resolve) => setImmediate(resolve));
        const enteredWhileHeld = [...entered];
        semaphore.signal();
        await first;

        expect(enteredWhileHeld).toEqual([]);
        expect(semaphore.take()).toBe(false);
        lightswitch.unlock();
        expect(semaphore.take()).toBe(false);
        await second;
        expect(entered).toHaveLength(2);
        lightswitch.unlock();
        expect(semaphore.take()).toBe(true);

        let enteredAgain = false;
        const next = lightswitch.lock().then(() => { enteredAgain = true; });
        await new Promise<void>((resolve) => setImmediate(resolve));
        const enteredWhileHeldAgain = enteredAgain;
        semaphore.signal();
        await next;
        lightswitch.unlock();

        expect(enteredWhileHeldAgain).toBe(false);
        expect(semaphore.take()).toBe(true);
    });

    it('retries a failed acquisition for queued lockers', async () => {
        const semaphore = new Semaphore(1);
        await semaphore.wait();
        const wait = semaphore.wait;
        const failure = new Error('semaphore acquisition failed');
        semaphore.wait = (): Promise<true> => {
            semaphore.wait = wait;
            return Promise.reject(failure);
        };
        const lightswitch = new Lightswitch(semaphore);
        const first = lightswitch.lock();
        const second = lightswitch.lock();

        await expect(first).rejects.toBe(failure);
        await expect(second).rejects.toBe(failure);

        const retry = lightswitch.lock();
        let entered = false;
        const retryEntered = retry.then(() => { entered = true; });
        await new Promise<void>((resolve) => setImmediate(resolve));
        const enteredWhileHeld = entered;
        semaphore.signal();
        await retryEntered;
        expect(semaphore.take()).toBe(false);
        lightswitch.unlock();

        expect(enteredWhileHeld).toBe(false);
        expect(semaphore.take()).toBe(true);
    });

    it('recovers when semaphore wait throws synchronously', async () => {
        const semaphore = new Semaphore(1);
        const wait = semaphore.wait;
        const failure = new Error('semaphore acquisition failed');
        semaphore.wait = (): Promise<true> => {
            semaphore.wait = wait;
            throw failure;
        };
        const lightswitch = new Lightswitch(semaphore);

        await expect(lightswitch.lock()).rejects.toBe(failure);
        await lightswitch.lock();
        expect(semaphore.take()).toBe(false);
        lightswitch.unlock();
        expect(semaphore.take()).toBe(true);
    });

    it('rejects unlocks when no locks are outstanding', async () => {
        const semaphore = new Semaphore(1);
        const lightswitch = new Lightswitch(semaphore);

        expect(() => lightswitch.unlock()).toThrow(RangeError);
        await lightswitch.lock();
        expect(semaphore.take()).toBe(false);
        lightswitch.unlock();
        expect(semaphore.take()).toBe(true);
        expect(() => lightswitch.unlock()).toThrow(RangeError);
    });

    it('rejects unlock while lockers are still waiting for the semaphore', async () => {
        const semaphore = new Semaphore(0);
        const lightswitch = new Lightswitch(semaphore);
        let entered = false;
        const pending = lightswitch.lock().then(() => { entered = true; });

        expect(() => lightswitch.unlock()).toThrow(RangeError);
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(entered).toBe(false);

        semaphore.signal();
        await pending;
        expect(entered).toBe(true);
        lightswitch.unlock();
        expect(semaphore.take()).toBe(true);
    });

    it('rejects pending and future lockers when its semaphore is closed, but lets holders unlock', async () => {
        const semaphore = new Semaphore(1);
        const holder = new Lightswitch(semaphore);
        const reason = new Error('room shutdown');

        await holder.lock();
        semaphore.close(reason);
        await expect(holder.lock()).rejects.toBe(reason);
        holder.unlock();

        const blocked = new Semaphore(0);
        const lightswitch = new Lightswitch(blocked);
        const first = lightswitch.lock();
        const second = lightswitch.lock();

        blocked.close(reason);
        await expect(first).rejects.toBe(reason);
        await expect(second).rejects.toBe(reason);
        expect(() => lightswitch.unlock()).toThrow(RangeError);
    });
});

describe('ReadWriteLock', () => {
    it('coordinates readers and writers', async () => {
        const rw = new ReadWriteLock();
        const fibers = [];
        const result = [] as string[];

        fibers.push(rw.protectReader(async () => {
            result.push('enter-r1');
            await sleep(100);
            result.push('exit-r1');
        }));

        fibers.push(rw.protectReader(async () => {
            result.push('enter-r2');
            await sleep(50);
            result.push('exit-r2');
        }));

        fibers.push(rw.protectWriter(async () => {
            result.push('enter-w1');
            await sleep(100);
            result.push('exit-w1');
        }));

        fibers.push(rw.protectWriter(async () => {
            result.push('enter-w2');
            await sleep(50);
            result.push('exit-w2');
        }));

        fibers.push(rw.protectReader(async () => {
            result.push('enter-r3');
            await sleep(50);
            result.push('exit-r3');
        }));

        await Promise.all(fibers);
        expect(result).toEqual([
            'enter-r1',
            'enter-r2',
            'exit-r2',
            'exit-r1',
            'enter-w1',
            'exit-w1',
            'enter-w2',
            'exit-w2',
            'enter-r3',
            'exit-r3',
        ]);
    });

    it('blocks all readers while a writer holds the lock', async () => {
        const rw = new ReadWriteLock();
        const writerEntered = new Semaphore(0);
        const releaseWriter = new Semaphore(0);
        const events: string[] = [];

        const writer = rw.protectWriter(async () => {
            events.push('writer entered');
            writerEntered.signal();
            await releaseWriter.wait();
            events.push('writer exited');
        });
        await writerEntered.wait();

        const first = rw.protectReader(() => { events.push('reader 1'); });
        const second = rw.protectReader(() => { events.push('reader 2'); });
        await new Promise<void>((resolve) => setImmediate(resolve));
        const eventsWhileWriting = [...events];
        releaseWriter.signal();
        await Promise.all([writer, first, second]);

        expect(eventsWhileWriting).toEqual(['writer entered']);
        expect(events.slice(0, 2)).toEqual(['writer entered', 'writer exited']);
        expect(events.slice(2).sort()).toEqual(['reader 1', 'reader 2']);
    });

    it('propagates reader lock acquisition failures', async (t) => {
        const failure = new Error('reader lock acquisition failed');
        const lock = t.mock.method(Lightswitch.prototype, 'lock', async () => { throw failure; });
        const rw = new ReadWriteLock();

        await expect(rw.protectReader(() => {})).rejects.toBe(failure);
        lock.mock.restore();
        expect(await rw.protectReader(() => 42)).toBe(42);
    });

    it('releases the reader lock after the callback completes', async () => {
        const rw = new ReadWriteLock();
        expect(await rw.protectReader(() => 42)).toBe(42);
        expect(await rw.protectWriter(() => 43)).toBe(43);
    });

    for (const holder of ['protectReader', 'protectWriter'] as const) {
        it(`rejects waiting and new callers when closed, but lets a ${holder === 'protectReader' ? 'reader' : 'writer'} finish`, async () => {
            const rw = new ReadWriteLock();
            const reason = new Error('lock shutdown');
            let release!: () => void;
            const holding = rw[holder](() => new Promise<string>((resolve) => { release = () => resolve('done'); }));
            await new Promise<void>((resolve) => setImmediate(resolve));

            const writer = rw.protectWriter(() => 'writer');
            const reader = rw.protectReader(() => 'reader');
            rw.close(reason);

            expect(rw.closed).toBe(true);
            expect(() => rw.throwIfClosed()).toThrow(reason);
            await expect(writer).rejects.toBe(reason);
            await expect(reader).rejects.toBe(reason);
            await expect(rw.protectReader(() => 'late')).rejects.toBe(reason);
            await expect(rw.protectWriter(() => 'late')).rejects.toBe(reason);

            release();
            await expect(holding).resolves.toBe('done');
        });
    }
});