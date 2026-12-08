import { expect } from 'expect';
import { describe, it } from 'node:test';
import { DRRData, DRRQueue, FairQueue } from '../src';
import { NonBlockingQueue } from '../src/private/queue';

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

        const invalidId = () => q.push({ id: 0 as any, data: 0, size: 0 });
        expect(invalidId).toThrow(TypeError);
        expect(invalidId).toThrow(`Flow ID must be a string; got number`);
        const undefinedData = () => q.push({ id: '', data: undefined as any, size: 0 });
        expect(undefinedData).toThrow(TypeError);
        expect(undefinedData).toThrow(`Queue cannot contain 'undefined' elements`);
        for (const size of ["" as any, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, Number.NaN]) {
            const invalidSize = () => q.push({ id: '', data: 0, size });
            expect(invalidSize).toThrow(TypeError);
            expect(invalidSize).toThrow(`The size must be a finite number`);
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