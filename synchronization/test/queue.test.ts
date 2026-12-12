import { expect } from 'expect';
import { describe, it } from 'node:test';
import { DRRData, FairQueue, Queue } from '../src';
import { BlockingQueue, Deque } from '../src/private/queue';

describe('Deque', () => {
    it('retains items in order', () => {
        const d = new Deque<number>();
        [1, 2, 3, 4, 5].forEach((n) => d.push(n));

        expect(d.retain((n) => n % 2 === 1)).toBe(2);
        expect(d.toArray()).toEqual([1, 3, 5]);

        expect(d.retain(() => false)).toBe(3);
        expect(d.length).toBe(0);
        d.push(6);
        expect(d.toArray()).toEqual([6]);
    });
});

describe('Queue', () => {
    it('preserves order', () => {
        const q = new Queue<number>();

        expect(q.push(10)).toBe(1);
        expect(q.length).toBe(1);
        expect(q.push(20)).toBe(2);
        expect(q.length).toBe(2);
        expect(q.push(30)).toBe(3);
        expect(q.length).toBe(3);

        expect(q.shift()).toBe(10);
        expect(q.length).toBe(2);
        expect(q.shift()).toBe(20);
        expect(q.length).toBe(1);
        expect(q.shift()).toBe(30);
        expect(q.length).toBe(0);

        expect(q.shift()).toBe(undefined);
        expect(q.length).toBe(0);

        expect(() => q.push(undefined as any)).toThrow(TypeError);
        expect(() => q.push(undefined as any)).toThrow(`Queue cannot contain 'undefined' elements`);
    });
});

function testBlockingQueue<W>(newQueue: (capacity: number) => BlockingQueue<string, W>, newValue: (data: string) => W) {
    it('requires a positive integer capacity', () => {
        for (const capacity of [0, -1, 0.5, NaN, Infinity, -Infinity]) {
            expect(() => newQueue(capacity)).toThrow(RangeError);
        }
    });

    it('rejects writes on a closed queue but lets readers drain it', async () => {
        const q = newQueue(3);
        q.push(newValue('one'));
        q.push(newValue('two'));
        q.close();
        q.close(new Error('ignored'));

        const closed = expect.objectContaining({ name: 'InvalidStateError', message: `${q.constructor.name} is closed` });
        expect(q.closed).toBe(true);
        expect(q.isFull()).toBe(false);
        expect(() => q.push(newValue('three'))).toThrow(closed);
        await expect(q.pushOrWait(newValue('three'))).rejects.toMatchObject({ name: 'InvalidStateError' });

        expect(q.isEmpty()).toBe(false);
        expect(q.shift()).toBe('one');
        expect(await q.shiftOrWait()).toBe('two');
        expect(q.isEmpty()).toBe(true);
        expect(() => q.shift()).toThrow(closed);
        await expect(q.shiftOrWait(1000)).rejects.toMatchObject({ name: 'InvalidStateError' });
    });

    it('closes with a custom reason', async () => {
        const q = newQueue(1);
        const reason = new Error('shutdown');
        const reader = q.shiftOrWait();

        q.close(reason);
        await expect(reader).rejects.toBe(reason);
        expect(() => q.throwIfClosed()).toThrow(reason);
        expect(() => q.push(newValue('one'))).toThrow(reason);
        expect(() => q.shift()).toThrow(reason);
    });

    it('cancels reads and writes with an AbortSignal', async () => {
        const q = newQueue(1);
        const reason = new Error('aborted');

        await expect(q.shiftOrWait({ signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
        q.push(newValue('one'));
        await expect(q.shiftOrWait({ signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
        await expect(q.pushOrWait(newValue('two'), { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);

        const ac = new AbortController();
        const writer = q.pushOrWait(newValue('two'), { signal: ac.signal });
        ac.abort(reason);
        await expect(writer).rejects.toBe(reason);
        expect(q.shift()).toBe('one');

        const ac2 = new AbortController();
        const reader = q.shiftOrWait({ signal: ac2.signal, timeout: 1000 });
        ac2.abort(reason);
        await expect(reader).rejects.toBe(reason);
        q.push(newValue('three'));
        expect(await q.shiftOrWait({ timeout: 0 })).toBe('three');
    });

    it('wakes and rejects all waiting readers and writers when closed', async () => {
        const empty = newQueue(1);
        const full = newQueue(1);
        full.push(newValue('one'));

        const waiters: Promise<unknown>[] = [
            empty.shiftOrWait(),
            empty.shiftOrWait(1000),
            full.pushOrWait(newValue('two')),
            full.pushOrWait(newValue('three'), 1000),
        ];
        let settled = 0;
        for (const waiter of waiters) {
            void waiter.then(
                () => { ++settled; },
                () => { ++settled; },
            );
        }

        empty.close();
        full.close();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(settled).toBe(waiters.length);
        for (const waiter of waiters) {
            await expect(waiter).rejects.toBeInstanceOf(DOMException);
            await expect(waiter).rejects.toMatchObject({ name: 'InvalidStateError' });
        }
    });

    it('wakes a reader for each pushed item', async () => {
        const q = newQueue(2);
        const readers = [q.shiftOrWait(), q.shiftOrWait()];

        q.push(newValue('one'));
        q.push(newValue('two'));

        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(q.length).toBe(0);
        expect(await Promise.all(readers)).toEqual(['one', 'two']);
    });

    it('blocks reads until data is available or the timeout expires', async () => {
        const q = newQueue(100);

        setTimeout(() => q.push(newValue('one')), 150);
        expect(await q.shiftOrWait(100)).toBe(undefined);
        expect(await Promise.all([q.shiftOrWait(100), q.shiftOrWait(100)])).toEqual(['one', undefined]);
    });

    it('wakes a writer for each freed slot', async () => {
        const q = newQueue(2);
        q.push(newValue('one'));
        q.push(newValue('two'));
        const writers = [
            q.pushOrWait(newValue('three')),
            q.pushOrWait(newValue('four')),
        ];

        q.shift();
        q.shift();

        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(q.length).toBe(2);
        expect(await Promise.all(writers)).toEqual([1, 2]);
        expect([q.shift(), q.shift()]).toEqual(['three', 'four']);
    });

    it('retains items in order and wakes a writer for each removed item', async () => {
        const q = newQueue(3);
        q.push(newValue('one'));
        q.push(newValue('two'));
        q.push(newValue('three'));
        const writers = [
            q.pushOrWait(newValue('four')),
            q.pushOrWait(newValue('five')),
        ];

        expect(q.retain((data) => data === 'two')).toBe(2);
        expect(await Promise.all(writers)).toEqual([2, 3]);
        expect(q.retain(() => true)).toBe(0);

        q.close();
        expect(q.retain((data) => data !== 'four')).toBe(1);
        expect([q.shift(), q.shift()]).toEqual(['two', 'five']);
    });

    it('filters items in shift() and shiftOrWait() and wakes writers for discarded slots', async () => {
        const q = newQueue(2);
        q.push(newValue('skip-1'));
        q.push(newValue('skip-2'));
        const writers = [
            q.pushOrWait(newValue('skip-3')),
            q.pushOrWait(newValue('good-1')),
        ];

        expect(q.shift((data) => !data.startsWith('skip-'))).toBeUndefined();
        await Promise.all(writers);
        expect(await q.shiftOrWait((data) => !data.startsWith('skip-'))).toBe('good-1');

        q.push(newValue('skip-4'));
        expect(await q.shiftOrWait({ timeout: 20, accept: (data) => !data.startsWith('skip-') })).toBeUndefined();

        setTimeout(() => q.push(newValue('good-2')), 10);
        expect(await q.shiftOrWait({ timeout: 200, accept: (data) => !data.startsWith('skip-') })).toBe('good-2');

        // If accept throws, the throwing item remains queued while previously discarded slots still wake writers
        q.push(newValue('skip-5'));
        q.push(newValue('boom'));
        const writer = q.pushOrWait(newValue('after'));
        expect(() => q.shift((data) => {
            if (data === 'boom') {
                throw new Error('predicate failed');
            }
            return false;
        })).toThrow('predicate failed');
        await writer;
        expect([q.shift(), q.shift()]).toEqual(['boom', 'after']);
    });

    it('rejects writes above capacity', () => {
        const q = newQueue(2);

        expect(q.push(newValue('one'))).toBe(1);
        expect(q.push(newValue('two'))).toBe(2);
        expect(() => q.push(newValue('three'))).toThrow(RangeError);
        expect(() => q.push(newValue('three'))).toThrow('Maximum queue capacity (2) reached');

        expect(q.shift()).toBe('one');
        expect(q.length).toBe(1);
        expect(q.push(newValue('four'))).toBe(2);
        expect(() => q.push(newValue('five'))).toThrow(RangeError);
        expect(() => q.push(newValue('five'))).toThrow('Maximum queue capacity (2) reached');
    });

    it('blocks writes until capacity is available or the timeout expires', async () => {
        const q = newQueue(2);

        expect(await q.pushOrWait(newValue('one'))).toBe(1);
        expect(await q.pushOrWait(newValue('two'))).toBe(2);
        expect(await q.pushOrWait(newValue('three'), 100)).toBe(undefined);

        expect(q.shift()).toBe('one');
        expect(q.length).toBe(1);

        setTimeout(() => q.shift(), 150);
        expect(await q.pushOrWait(newValue('four'), 100)).toBe(2);
        expect(await q.pushOrWait(newValue('five'), 100)).toBe(undefined);
        expect(await q.pushOrWait(newValue('six'),  100)).toBe(2);

        expect(q.shift()).toBe('four');
        expect(q.shift()).toBe('six');
        expect(q.shift()).toBe(undefined);
    });
}

describe('Blocking Queue', () => {
    testBlockingQueue((capacity) => new Queue<string>(capacity), (data) => data);
});

describe('Blocking FairQueue', () => {
    testBlockingQueue<DRRData<string>>(
        (capacity) => new FairQueue<string>(capacity),
        (data) => ({ id: 'id', data, size: 1 }),
    );

    it('reads waiting flows fairly', async () => {
        const q = new FairQueue<string>();

        setTimeout(() => {
            q.push({ id: '1', data: 'one',   size: 1});
            q.push({ id: '1', data: 'two',   size: 1});
            q.push({ id: '2', data: 'three', size: 1});
        }, 150);

        expect(await q.shiftOrWait(100)).toBe(undefined);
        expect(await Promise.all([q.shiftOrWait(100), q.shiftOrWait(100), q.shiftOrWait(100), q.shiftOrWait(100)])).toEqual(['one', 'three', 'two', undefined]);
    });

    it('schedules waiting writers fairly', async () => {
        const q = new FairQueue<string>(1);

        // Fill up queue
        q.push({ id: '10', data: 'zero', size: 1});

        // Put some work in the wait queue
        q.pushOrWait({ id: '1', data: 'one',   size: 1});
        q.pushOrWait({ id: '1', data: 'two',   size: 1});
        q.pushOrWait({ id: '2', data: 'three', size: 1});

        expect(q.length).toBe(1);
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(q.length).toBe(1);

        expect(q.shift()).toBe('zero');
        expect(q.shift()).toBe(undefined); // The writer should not have been scheduled yet

        expect(await q.shiftOrWait()).toBe('one');
        expect(await q.shiftOrWait()).toBe('three');
        expect(await q.shiftOrWait()).toBe('two');
        expect(await q.shiftOrWait(100)).toBe(undefined);
    });
});
