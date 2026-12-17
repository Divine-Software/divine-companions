import { expect } from '@std/expect';
import { getEventListeners } from 'node:events';
import { describe, it } from 'node:test';
import { Condition, FairCondition, FairSignal, Signal } from '../src/index.ts';
import { Deque } from '../src/private/queue.ts';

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

for (const [name, create, wait] of [
    ['Signal', () => new Signal<string>(), (s: any, opts?: any) => (s as Signal<string>).wait(opts)],
    ['FairSignal', () => new FairSignal<string>(), (s: any, opts?: any) => (s as FairSignal<string>).wait('id', opts)],
] as const) {
    describe(`${name} cancellation`, () => {
        it('rejects at once when the signal is already aborted', async () => {
            const signal = create();
            const reason = new Error('aborted');

            await expect(wait(signal, { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
            expect(signal.notify('none')).toBe(false);
        });

        it('rejects an aborted waiter and wakes the next one instead', async () => {
            const signal = create();
            const ac     = new AbortController();
            const first  = wait(signal, { signal: ac.signal });
            const second = wait(signal);

            ac.abort();
            await expect(first).rejects.toMatchObject({ name: 'AbortError' });
            expect(signal.notify('one')).toBe(true);
            expect(await second).toBe('one');
            expect(signal.notify('none')).toBe(false);
        });

        it('removes its abort listener when woken or timed out', async () => {
            const signal = create();
            const ac     = new AbortController();
            const woken  = wait(signal, { signal: ac.signal });

            expect(getEventListeners(ac.signal, 'abort')).toHaveLength(1);
            signal.notify('one');
            expect(await woken).toBe('one');
            expect(await wait(signal, { signal: ac.signal, timeout: 0 })).toBe(undefined);
            expect(getEventListeners(ac.signal, 'abort')).toHaveLength(0);
        });

        it('rejects current and future waiters when closed', async () => {
            const signal = create();
            const waiter = wait(signal);

            signal.close();
            signal.close(new Error('ignored'));
            expect(signal.closed).toBe(true);
            await expect(waiter).rejects.toMatchObject({ name: 'InvalidStateError', message: `${name} is closed` });
            await expect(wait(signal)).rejects.toMatchObject({ name: 'InvalidStateError' });
            expect(() => signal.throwIfClosed()).toThrow(`${name} is closed`);
            expect(signal.notify('none')).toBe(false);
            expect(signal.value).toBe(undefined);
        });

        it('closes with a custom reason', async () => {
            const signal = create();
            const reason = new Error('shutdown');
            const waiter = wait(signal, 100);

            signal.close(reason);
            await expect(waiter).rejects.toBe(reason);
            await expect(wait(signal)).rejects.toBe(reason);
        });
    });
}

describe('Condition', () => {
    it('supports abort signals and closing', async () => {
        const cond = new Condition();
        const ac   = new AbortController();
        const aborted = cond.wait({ signal: ac.signal });
        const closed  = cond.wait();

        expect(await cond.wait({ timeout: 0 })).toBe(false);
        ac.abort();
        await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
        cond.close();
        await expect(closed).rejects.toThrow('Condition is closed');
        expect(cond.notifyAll()).toBe(false);
    });

    it('wakes all waiters', async () => {
        const cond = new Condition();

        const waiters = Promise.all([cond.wait().then(() => 'A'), cond.wait().then(() => 'B'), cond.wait().then(() => 'C')]);
        cond.notifyAll();
        expect(await waiters).toEqual(['A', 'B', 'C']);
    });

    it('compacts timed-out waiters without losing live ones', async (t) => {
        const retain = t.mock.method(Deque.prototype, 'retain');
        const cond = new Condition();
        let woken = 0;
        const live = Array.from({ length: 10 }, () => cond.wait().then(() => ++woken));

        for (let i = 0; i < 100; ++i) {
            expect(await cond.wait(0)).toBe(false);
        }

        // Compacts periodically, not on every timeout
        expect(retain.mock.callCount()).toBeGreaterThan(0);
        expect(retain.mock.callCount()).toBeLessThanOrEqual(10);

        cond.notifyAll();
        await Promise.all(live);
        expect(woken).toBe(10);
    });
});

describe('FairCondition', () => {
    it('supports abort signals and closing', async () => {
        const cond = new FairCondition();
        const ac   = new AbortController();
        const aborted = cond.wait('1', { signal: ac.signal });
        const closed  = cond.wait('2');

        expect(await cond.wait('3', { timeout: 0 })).toBe(false);
        ac.abort();
        await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
        cond.close();
        await expect(closed).rejects.toThrow('FairCondition is closed');
        expect(cond.notifyAll()).toBe(false);
    });

    it('wakes all waiters fairly', async () => {
        const cond = new FairCondition();
        let counter = 0;

        const waiters = Promise.all([cond.wait('1').then(() => ++counter), cond.wait('1').then(() => ++counter), cond.wait('2').then(() => ++counter)]);
        cond.notifyAll();
        expect(await waiters).toEqual([1, 3, 2]);
    });

    it('wakes live waiters fairly after compacting timed-out waiters', async (t) => {
        const retain = t.mock.method(Deque.prototype, 'retain');
        const cond = new FairCondition();
        const order: string[] = [];
        const live = [cond.wait('1').then(() => order.push('a')),
                      cond.wait('1').then(() => order.push('b')),
                      cond.wait('2').then(() => order.push('c'))];

        for (let i = 0; i < 20; ++i) {
            expect(await cond.wait(i % 2 ? '1' : '3', 0)).toBe(false);
        }

        expect(retain.mock.callCount()).toBeGreaterThan(0);
        cond.notifyAll();
        await Promise.all(live);
        expect(order).toEqual(['a', 'c', 'b']);
    });

    it('does not charge flow quantum for uncompacted aborted waiters', async () => {
        const cond = new FairCondition();
        const order: string[] = [];
        const ac = new AbortController();
        const dead  = cond.wait('a', { signal: ac.signal });
        const aLive = cond.wait('a').then(() => order.push('a'));
        const b1    = cond.wait('b').then(() => order.push('b1'));
        const b2    = cond.wait('b').then(() => order.push('b2'));

        ac.abort();
        await expect(dead).rejects.toMatchObject({ name: 'AbortError' });

        cond.notifyAll();
        await Promise.all([aLive, b1, b2]);
        expect(order).toEqual(['a', 'b1', 'b2']);
    });

    it('supports non-string flow IDs', async () => {
        const cond = new FairCondition<number>();
        const order: string[] = [];
        const waiters = [
            cond.wait(1).then(() => order.push('1a')),
            cond.wait(1).then(() => order.push('1b')),
            cond.wait(2).then(() => order.push('2a')),
        ];

        cond.notifyAll();
        await Promise.all(waiters);
        expect(order).toEqual(['1a', '2a', '1b']);
    });
});
