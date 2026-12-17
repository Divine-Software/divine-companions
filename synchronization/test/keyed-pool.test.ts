import { expect } from '@std/expect';
import { describe, it } from 'node:test';
import { FairSemaphore, KeyedPool, Mutex, Semaphore } from '../src/index.ts';

function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => { resolve = r });

    return { promise, resolve };
}

describe('KeyedPool', () => {
    it('shares a value for concurrent callbacks with the same key', async () => {
        const keys: string[] = [];
        const pool = new KeyedPool((key: string) => {
            keys.push(key);
            return new FairSemaphore(1);
        });

        let firstSemaphore: FairSemaphore | undefined;
        const started = deferred();
        const hold    = deferred();
        const first   = pool.with('user-a', async (semaphore) => {
            firstSemaphore = semaphore;
            started.resolve();
            await hold.promise;
        });

        await started.promise;
        await pool.with('user-a', (semaphore) => {
            expect(semaphore).toBe(firstSemaphore);
        });
        await pool.with('user-b', (semaphore) => {
            expect(semaphore).not.toBe(firstSemaphore);
        });
        expect(keys).toEqual(['user-a', 'user-b']);
        expect(pool.size).toBe(1);

        hold.resolve();
        await first;
        expect(pool.size).toBe(0);

        await pool.with('user-a', (semaphore) => {
            expect(semaphore).not.toBe(firstSemaphore);
        });
        expect(keys).toEqual(['user-a', 'user-b', 'user-a']);
    });

    it('closes the value when the last callback settles, even if it throws', async () => {
        let mutex: Mutex | undefined;
        const pool = new KeyedPool((_key: string) => mutex = new Mutex());

        await expect(pool.with('k', () => {
            throw new Error('callback failed');
        })).rejects.toThrow('callback failed');

        expect(mutex!.closed).toBe(true);
        expect(pool.size).toBe(0);
    });

    it('closes active values and rejects new callbacks when closed', async () => {
        const pool    = new KeyedPool((_key: string) => new Semaphore(0));
        const started = deferred();
        const waiter  = pool.with('k', (semaphore) => {
            started.resolve();
            return semaphore.wait();
        });

        await started.promise;
        pool.close(new Error('shutting down'));
        pool.close(new Error('ignored'));

        await expect(waiter).rejects.toThrow('shutting down');
        await expect(pool.with('k', () => {})).rejects.toThrow('shutting down');
        expect(pool.size).toBe(0);
        expect(pool.closed).toBe(true);
    });

    it('closes when disposed', async () => {
        const pool = new KeyedPool((_key: string) => new Mutex());

        {
            using _pool = pool;
        }

        await expect(pool.with('k', () => {})).rejects.toMatchObject({ name: 'InvalidStateError' });
    });
});
