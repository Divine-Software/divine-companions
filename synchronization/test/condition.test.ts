import { expect } from 'expect';
import { describe, it } from 'node:test';
import { FairSignal, Signal, FairCondition, Condition } from '../src';
import { Deque } from '../src/private/queue';

describe('Signal', () => {
    it('rejects undefined', () => {
        const signal = new Signal<string>();

        expect(() => signal.notify(undefined as any)).toThrow(TypeError);
        expect(() => signal.notify(undefined as any)).toThrow(`Signal cannot send 'undefined'`);
    });

    it('accepts an initial value without waking waiters', async () => {
        const signal = new Signal<number>(0);

        expect(signal.value).toBe(0);
        expect(await signal.wait(0)).toBe(undefined);

        const waiter = signal.wait();
        signal.notify(1);

        expect(await waiter).toBe(1);
        expect(signal.value).toBe(1);
    });

    it('stores the last value', () => {
        const signal1 = new Signal<string>();

        expect(signal1.value).not.toBeDefined();
        signal1.notify('one');
        expect(signal1.value).toBe('one');

        const signal2 = new Signal<string>();

        expect(signal2.value).not.toBeDefined();
        signal2.notifyAll('all');
        expect(signal2.value).toBe('all');
    });

    it('wakes one waiter', async () => {
        const signal = new Signal<string>();

        signal.notify('none');
        setTimeout(() => signal.notify('one'), 0);

        expect(await signal.wait()).toBe('one');
    });

    it('times out', async () => {
        const signal = new Signal<string>();

        signal.notify('none');
        expect(await signal.wait(100)).toBe(undefined);
    });

    it('wakes one of many waiters', async () => {
        const signal = new Signal<string>();

        setTimeout(() => signal.notify('one'), 0);
        expect(await Promise.all([signal.wait(), signal.wait(100)])).toEqual(['one', undefined]);
    });

    it('wakes all waiters', async () => {
        const signal = new Signal<string>();

        setTimeout(() => signal.notifyAll('all'), 0);
        expect(await Promise.all([signal.wait(), signal.wait(100)])).toEqual(['all', 'all']);
    });
});

describe('FairSignal', () => {
    it('accepts constructor as a flow ID', async () => {
        const signal = new FairSignal<string>();
        const waiter = signal.wait('constructor');

        signal.notify('one');
        expect(await waiter).toBe('one');
    });

    it('accepts an initial value without waking waiters', async () => {
        const signal = new FairSignal<boolean>(false);

        expect(signal.value).toBe(false);
        expect(await signal.wait('flow', 0)).toBe(undefined);

        const waiter = signal.wait('flow');
        signal.notify(true);

        expect(await waiter).toBe(true);
        expect(signal.value).toBe(true);
    });

    it('stores the last value', () => {
        const signal1 = new FairSignal<string>();

        expect(signal1.value).not.toBeDefined();
        signal1.notify('one');
        expect(signal1.value).toBe('one');

        const signal2 = new FairSignal<string>();

        expect(signal2.value).not.toBeDefined();
        signal2.notifyAll('all');
        expect(signal2.value).toBe('all');
    });

    it('wakes one waiter', async () => {
        const signal = new FairSignal<string>();

        signal.notify('none');
        setTimeout(() => signal.notify('one'), 0);

        expect(await signal.wait('1')).toBe('one');
    });

    it('times out', async () => {
        const signal = new FairSignal<string>();

        signal.notify('none');
        expect(await signal.wait('1', 100)).toBe(undefined);
    });

    it('wakes one of many waiters', async () => {
        const signal = new FairSignal<string>();

        setTimeout(() => signal.notify('one'), 0);
        expect(await Promise.all([signal.wait('1'), signal.wait('2', 100)])).toEqual(['one', undefined]);
    });

    it('wakes all waiters', async () => {
        const signal = new FairSignal<string>();

        setTimeout(() => signal.notifyAll('all'), 0);
        expect(await Promise.all([signal.wait('1'), signal.wait('1', 100)])).toEqual(['all', 'all']);
    });

    it('wakes waiters fairly', async () => {
        const signal = new FairSignal<string>();

        setTimeout(() => signal.notify('one'), 0);
        setTimeout(() => signal.notify('two'), 0);
        setTimeout(() => signal.notify('three'), 0);

        expect(await Promise.all([signal.wait('1'), signal.wait('1'), signal.wait('2')])).toEqual(['one', 'three', 'two']);
    });
});

describe('Condition', () => {
    it('wakes all waiters', async () => {
        const cond = new Condition();

        const waiters = Promise.all([cond.wait().then(() => 'A'), cond.wait().then(() => 'B'), cond.wait().then(() => 'C')]);
        cond.notifyAll();
        expect(await waiters).toEqual(['A', 'B', 'C']);
    });

    it('compacts timed-out waiters without losing live ones', async (t) => {
        const filter = t.mock.method(Deque.prototype, 'filter');
        const cond = new Condition();
        let woken = 0;
        const live = Array.from({ length: 10 }, () => cond.wait().then(() => ++woken));

        for (let i = 0; i < 100; ++i) {
            expect(await cond.wait(0)).toBe(false);
        }

        // Compacts periodically, not on every timeout
        expect(filter.mock.callCount()).toBeGreaterThan(0);
        expect(filter.mock.callCount()).toBeLessThanOrEqual(10);

        cond.notifyAll();
        await Promise.all(live);
        expect(woken).toBe(10);
    });
});

describe('FairCondition', () => {
    it('wakes all waiters fairly', async () => {
        const cond = new FairCondition();
        let counter = 0;

        const waiters = Promise.all([cond.wait('1').then(() => ++counter), cond.wait('1').then(() => ++counter), cond.wait('2').then(() => ++counter)]);
        cond.notifyAll();
        expect(await waiters).toEqual([1, 3, 2]);
    });

    it('wakes live waiters fairly after compacting timed-out waiters', async (t) => {
        const filter = t.mock.method(Deque.prototype, 'filter');
        const cond = new FairCondition();
        const order: string[] = [];
        const live = [cond.wait('1').then(() => order.push('a')),
                      cond.wait('1').then(() => order.push('b')),
                      cond.wait('2').then(() => order.push('c'))];

        for (let i = 0; i < 20; ++i) {
            expect(await cond.wait(i % 2 ? '1' : '3', 0)).toBe(false);
        }

        expect(filter.mock.callCount()).toBeGreaterThan(0);
        cond.notifyAll();
        await Promise.all(live);
        expect(order).toEqual(['a', 'c', 'b']);
    });

    it('rejects a non-string flow ID', async () => {
        const result = new FairCondition().wait(1 as any, 100);
        await expect(result).rejects.toThrow(TypeError);
        await expect(result).rejects.toThrow(`Flow ID must be a string; got number`);
    });
});
