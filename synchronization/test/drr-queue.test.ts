import { expect } from '@std/expect';
import { describe, it } from 'node:test';
import { DRRData, DRRQueue, FairQueue } from '../src/index.ts';
import { NonBlockingQueue } from '../src/private/queue.ts';

const queues: [string, () => NonBlockingQueue<number, DRRData<number>>][] = [
    ['DRRQueue', () => new DRRQueue<number>()],
    ['FairQueue', () => new FairQueue<number>()],
];

queues.forEach(([name, createQueue]) => describe(name, () => {
    it('preserves order within a flow and validates input', () => {
        const q = createQueue();
        expect(q.push({ id: '1', data: 10, size: 1 })).toBe(1);
        expect(q.length).toBe(1);
        expect(q.push({ id: '1', data: 20, size: 1 })).toBe(2);
        expect(q.length).toBe(2);
        expect(q.push({ id: '1', data: 30, size: 1 })).toBe(3);
        expect(q.length).toBe(3);

        expect(q.shift()).toBe(10);
        expect(q.length).toBe(2);
        expect(q.shift()).toBe(20);
        expect(q.length).toBe(1);
        expect(q.shift()).toBe(30);
        expect(q.length).toBe(0);

        expect(q.shift()).toBe(undefined);
        expect(q.length).toBe(0);

        const undefinedData = () => q.push({ id: '', data: undefined as any, size: 0 });
        expect(undefinedData).toThrow(TypeError);
        expect(undefinedData).toThrow(`Queue cannot contain 'undefined' elements`);
        for (const size of ["" as any, 0, -1, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, Number.NaN]) {
            const invalidSize = () => q.push({ id: '', data: 0, size });
            expect(invalidSize).toThrow(RangeError);
            expect(invalidSize).toThrow(`The size must be a positive finite number`);
        }
    });

    it('orders flows fairly', () => {
        const q = createQueue();
        expect(q.push({ id: '2', data: 11, size: 1 })).toBe(1);
        expect(q.length).toBe(1);
        expect(q.push({ id: '2', data: 21, size: 1 })).toBe(2);
        expect(q.length).toBe(2);
        expect(q.push({ id: '1', data: 31, size: 1 })).toBe(3);
        expect(q.length).toBe(3);

        expect(q.shift()).toBe(11);
        expect(q.length).toBe(2);
        expect(q.shift()).toBe(31);
        expect(q.length).toBe(1);
        expect(q.shift()).toBe(21);
        expect(q.length).toBe(0);

        expect(q.shift()).toBe(undefined);
        expect(q.length).toBe(0);
    });

    it('accepts constructor as a flow ID', () => {
        const q = createQueue();

        q.push({ id: 'constructor', data: 11, size: 1 });
        q.push({ id: 'constructor', data: 21, size: 1 });
        q.push({ id: 'other', data: 31, size: 1 });

        expect([q.shift(), q.shift(), q.shift()]).toEqual([11, 31, 21]);
    });
}));

describe('DRRQueue.retain', () => {
    it('removes items while keeping the length and fair order', () => {
        const q = new DRRQueue<number>();
        q.push({ id: 'a', data: 1, size: 1 });
        q.push({ id: 'a', data: 2, size: 1 });
        q.push({ id: 'a', data: 3, size: 1 });
        q.push({ id: 'b', data: 4, size: 1 });
        q.push({ id: 'b', data: 5, size: 1 });
        q.push({ id: 'c', data: 6, size: 1 });

        expect(q.retain((data) => data !== 2 && data !== 6)).toBe(2);

        expect(q.length).toBe(4);
        expect([q.shift(), q.shift(), q.shift(), q.shift(), q.shift()]).toEqual([1, 4, 3, 5, undefined]);
        expect(q.length).toBe(0);
    });

    it('reuses flows emptied by retain', () => {
        const q = new DRRQueue<number>();
        q.push({ id: 'a', data: 1, size: 1 });
        q.push({ id: 'a', data: 2, size: 1 });
        q.push({ id: 'b', data: 3, size: 1 });
        q.push({ id: 'c', data: 4, size: 1 });
        expect(q.shift()).toBe(1); // 'a' is now the active flow

        q.retain((data) => data !== 2 && data !== 4);
        q.push({ id: 'a', data: 5, size: 1 });
        q.push({ id: 'c', data: 6, size: 1 });

        expect(q.length).toBe(3);
        // Flows emptied by retain rejoin the round in the order they get new items
        expect([q.shift(), q.shift(), q.shift(), q.shift()]).toEqual([3, 5, 6, undefined]);
        expect(q.length).toBe(0);
    });

    it('leaves the queue unchanged if the predicate throws', () => {
        const q = new DRRQueue<number>();
        q.push({ id: 'a', data: 1, size: 1 });
        q.push({ id: 'a', data: 2, size: 1 });
        q.push({ id: 'b', data: 3, size: 1 });

        // Flow 'a' is fully evaluated (and would be emptied) before flow 'b' throws
        expect(() => q.retain((data) => { if (data === 3) throw new Error('boom'); return false; })).toThrow('boom');

        expect(q.length).toBe(3);
        expect([q.shift(), q.shift(), q.shift(), q.shift()]).toEqual([1, 3, 2, undefined]);
    });
});

describe('DRRQueue deficit', () => {
    it('does not keep credit from before a flow went idle', () => {
        const q = new DRRQueue<string>(3);
        q.push({ id: 'a', data: 'a0', size: 1 });
        expect(q.shift()).toBe('a0'); // 'a' has 2 credits left, but is now idle
        expect(q.shift()).toBe(undefined);

        for (const id of ['a', 'b']) {
            for (let i = 1; i <= 5; ++i) {
                q.push({ id, data: `${id}${i}`, size: 1 });
            }
        }

        const result = Array.from({ length: 10 }, () => q.shift());
        expect(result).toEqual(['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'a4', 'a5', 'b4', 'b5']);
    });

    it('sends a flow that just emptied to the back of the round', () => {
        const q = new DRRQueue<string>(3);
        q.push({ id: 'a', data: 'a0', size: 1 });
        q.push({ id: 'b', data: 'b0', size: 1 });
        q.push({ id: 'b', data: 'b1', size: 1 });

        expect(q.shift()).toBe('a0'); // 'a' is empty with 2 credits left
        q.push({ id: 'a', data: 'a1', size: 1 });

        expect([q.shift(), q.shift(), q.shift(), q.shift()]).toEqual(['b0', 'b1', 'a1', undefined]);
    });
});

describe('DRRQueue flows', () => {
    it('forgets flows once they are empty', () => {
        const q = new DRRQueue<number>();
        const flowIds = () => [...(q as unknown as { _flows: Map<string, unknown> })._flows.keys()];

        for (let i = 0; i < 100; ++i) {
            q.push({ id: `flow${i}`, data: i, size: 1 });
        }

        q.push({ id: 'kept', data: 100, size: 1 });
        q.push({ id: 'kept', data: 101, size: 1 });

        for (let i = 0; i <= 100; ++i) {
            expect(q.shift()).toBe(i);
        }

        expect(flowIds()).toEqual(['kept']);

        expect(q.retain(() => false)).toBe(1);
        expect(flowIds()).toEqual([]);
        expect(q.length).toBe(0);
    });

    it('supports non-string flow IDs', () => {
        const q = new DRRQueue<string, number>();
        q.push({ id: 1, data: '1a', size: 1 });
        q.push({ id: 1, data: '1b', size: 1 });
        q.push({ id: 2, data: '2a', size: 1 });

        expect([q.shift(), q.shift(), q.shift(), q.shift()]).toEqual(['1a', '2a', '1b', undefined]);
    });

    it('skips rejected items in shift() without charging deficit and deactivates emptied flows', () => {
        const q = new DRRQueue<string>(1);
        q.push({ id: 'a', data: 'skip-a1', size: 1 });
        q.push({ id: 'a', data: 'live-a',  size: 1 });
        q.push({ id: 'b', data: 'skip-b1', size: 1 });
        q.push({ id: 'c', data: 'live-c',  size: 1 });

        const accept = (data: string) => !data.startsWith('skip-');

        expect(q.shift(accept)).toBe('live-a');
        expect(q.shift(accept)).toBe('live-c');
        expect(q.shift(accept)).toBeUndefined();
        expect(q.length).toBe(0);
    });

    it('rejects invalid quantum sizes', () => {
        for (const quantum of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(() => new DRRQueue(quantum)).toThrow(RangeError);
        }
    });
});