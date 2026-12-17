import { expect } from '@std/expect';
import { describe, it, type TestContext } from 'node:test';
import { RateLimiter } from '../src/index.ts';

function mockClock(t: TestContext, start = 0) {
    const clock = { now: start };
    t.mock.method(performance, 'now', () => clock.now);
    return clock;
}

describe('RateLimiter', () => {
    it('periodically reclaims fully refilled entries', (t) => {
        t.mock.timers.enable({ apis: ['setInterval'] });
        const clock = mockClock(t);
        using limiter = new RateLimiter({ limit: 1, period: 1 });

        limiter.limit('a').take();
        clock.now = 1;
        expect(Reflect.get(limiter, '_state').entries.size).toBe(1);

        t.mock.timers.tick(60_000);
        expect(Reflect.get(limiter, '_state').entries.size).toBe(0);
    });

    it('clears a browser-style numeric timer ID on disposal', (t) => {
        const timerId = 7;
        t.mock.method(globalThis, 'setInterval', () => timerId);
        const clear = t.mock.method(globalThis, 'clearInterval', () => undefined);

        {
            using _limiter = new RateLimiter({ limit: 1, period: 10 });
        }

        expect(clear.mock.calls.map((call) => call.arguments)).toEqual([[timerId]]);
    });

    it('does not track or charge keys until a handle takes quota', (t) => {
        mockClock(t);
        using limiter = new RateLimiter({ limit: 1, period: 10 }, 1);
        const a = limiter.limit('a');
        const b = limiter.limit('b');

        expect(a.waitingTime).toBe(0);
        expect(b.take()).toBeDefined();
        expect(a.take()).toBeUndefined();
        b.reset();
        expect(a.take()).toBeDefined();
    });

    it('charges all windows or none and tracks keys independently', (t) => {
        const clock = mockClock(t);
        using limiter = new RateLimiter([{ limit: 2, period: 10 }, { limit: 3, period: 60 }]);

        const a = limiter.limit('a');
        const a2 = limiter.limit('a', 2);

        expect(a2.take()).toBeDefined();
        expect(a.waitingTime).toBe(5);
        expect(a.take()).toBeUndefined();
        expect(() => limiter.limit('a', 3)).toThrow(RangeError);
        expect(limiter.limit('b', 2).take()).toBeDefined();
        clock.now = 5;
        expect(a.take()).toBeDefined();
        clock.now = 10;
        expect(a.take()).toBeUndefined();
        expect(a.waitingTime).toBe(10);
        clock.now = 20;
        expect(a2.take()).toBeUndefined();
        expect(a.take()).toBeDefined();
    });

    it('reports the number of immediately available cost-sized charges', (t) => {
        const clock = mockClock(t);
        using limiter = new RateLimiter([{ limit: 5, period: 50 }, { limit: 4, period: 40 }]);
        const a = limiter.limit('a', 2);

        expect(a.remaining).toBe(2);
        a.take();
        expect(a.remaining).toBe(1);

        clock.now = 10;
        expect(a.remaining).toBe(1);

        clock.now = 20;
        expect(a.remaining).toBe(2);
    });

    it('reports no remaining charges when capacity is full', (t) => {
        const clock = mockClock(t);
        using limiter = new RateLimiter({ limit: 2, period: 20 }, 1);
        const a = limiter.limit('a');
        const b = limiter.limit('b');

        expect(b.remaining).toBe(2);
        a.take();
        expect(b.remaining).toBe(0);

        clock.now = 20;
        expect(b.remaining).toBe(2);
    });

    it('undoes the original cost once and ignores undo after reset', (t) => {
        mockClock(t);
        using limiter = new RateLimiter({ limit: 3, period: 30 });
        const a = limiter.limit('a');
        const a2 = limiter.limit('a', 2);
        const charge = a2.take()!;
        const stale = a.take()!;

        expect(a.take()).toBeUndefined();
        charge();
        expect(a2.take()).toBeDefined();
        charge();
        expect(a.take()).toBeUndefined();

        a2.reset();
        expect(limiter.limit('a', 3).take()).toBeDefined();
        stale();
        expect(a.take()).toBeUndefined();
    });

    it('does not let a stale undo credit a bucket that fully refilled', (t) => {
        const clock = mockClock(t);
        using limiter = new RateLimiter({ limit: 1, period: 10 });
        const a = limiter.limit('a');
        const stale = a.take()!;

        clock.now = 10;
        expect(a.take()).toBeDefined();
        stale();
        expect(a.waitingTime).toBe(10);
    });

    it('reclaims fully refilled keys without evicting active quota', (t) => {
        const clock = mockClock(t);
        using limiter = new RateLimiter({ limit: 2, period: 20 }, 1);

        limiter.limit('a', 2).take();
        clock.now = 10;
        expect(limiter.limit('b').waitingTime).toBe(10);
        expect(limiter.limit('b').take()).toBeUndefined();
        expect(limiter.limit('a').take()).toBeDefined();
        clock.now = 30;
        expect(limiter.limit('b').take()).toBeDefined();
    });

    it('wakes a waiter on undo and returns undefined on timeout', async () => {
        using limiter = new RateLimiter({ limit: 1, period: 60_000 });
        const a = limiter.limit('a');
        const charge = a.take()!;
        const waiter = a.wait(1000);

        charge();
        expect(await waiter).toBeDefined();
        expect(await a.wait(5)).toBeUndefined();
    });

    it('waits for quota to refill without an undo or reset', async () => {
        using limiter = new RateLimiter({ limit: 1, period: 15 });

        expect(limiter.limit('a').take()).toBeDefined();
        expect(await limiter.limit('a').wait(1000)).toBeDefined();
    });

    it('uses the bound cost when waiting and wakes on reset through another handle', async (t) => {
        mockClock(t);
        using limiter = new RateLimiter({ limit: 3, period: 60_000 });
        const a = limiter.limit('a', 2);

        a.take();
        const waiter = a.wait(1000);
        limiter.limit('a').reset();

        const charge = await waiter;
        expect(charge).toBeDefined();
        expect(a.waitingTime).toBe(20_000);
        expect(limiter.limit('a').take()).toBeDefined();
        charge!();
        expect(a.take()).toBeDefined();
    });

    it('retains tracked keys, invalidating their refunds and waking waiters', async (t) => {
        const clock = mockClock(t);
        using limiter = new RateLimiter([{ limit: 1, period: 60_000 }, { limit: 2, period: 30_000 }]);
        const a = limiter.limit('a');
        const b = limiter.limit('b');
        const refund = a.take()!;

        clock.now = 10_000;
        b.take();
        const waiter = a.wait(1000);
        const visited: [string, number][] = [];

        expect(limiter.retain(([key, refilledIn]) => (visited.push([key, refilledIn]), key !== 'a'))).toBe(1);
        expect(visited).toEqual([['a', 50_000], ['b', 60_000]]);
        expect(await waiter).toBeDefined();
        refund();
        expect(a.take()).toBeUndefined();
        expect(b.take()).toBeUndefined();
        expect(limiter.retain(() => true)).toBe(0);
    });

    it('does not visit or remove entries that the retain predicate removed', (t) => {
        mockClock(t);
        using limiter = new RateLimiter({ limit: 1, period: 60_000 });
        const visited: string[] = [];

        limiter.limit('a').take();
        limiter.limit('b').take();

        expect(limiter.retain(([key]) => {
            visited.push(key);
            limiter.limit('b').reset();
            return false;
        })).toBe(1);
        expect(visited).toEqual(['a']);
    });

    it('rejects aborted waiters and closes pending waits on disposal', async () => {
        using limiter = new RateLimiter({ limit: 1, period: 60_000 });
        const controller = new AbortController();
        const a = limiter.limit('a');
        a.take();
        const aborted = a.wait({ signal: controller.signal });
        const closed = a.wait();

        controller.abort();
        await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
        {
            using _limiter = limiter;
        }
        await expect(closed).rejects.toMatchObject({ name: 'InvalidStateError' });
        expect(() => a.take()).toThrow('RateLimiter is closed');
        expect(() => a.reset()).toThrow('RateLimiter is closed');
        expect(() => limiter.retain(() => false)).toThrow('RateLimiter is closed');
        expect(a.waitingTime).toBe(Infinity);
        expect(a.remaining).toBe(0);
        expect(limiter.closed).toBe(true);
        expect(() => limiter.limit('b')).toThrow('RateLimiter is closed');
    });

    it('validates rules, capacity, cost, and timeout', async () => {
        expect(() => new RateLimiter([])).toThrow(RangeError);
        expect(() => new RateLimiter({ limit: 0, period: 10 })).toThrow(RangeError);
        expect(() => new RateLimiter({ limit: 1, period: 0 })).toThrow(RangeError);
        expect(() => new RateLimiter({ limit: Number.MAX_SAFE_INTEGER, period: 2 })).toThrow(RangeError);
        expect(() => new RateLimiter({ limit: 1, period: 10 }, 0)).toThrow(RangeError);

        using limiter = new RateLimiter({ limit: 2, period: 10 });
        expect(limiter.closed).toBe(false);
        expect(() => limiter.limit('a', 0)).toThrow(RangeError);
        expect(() => limiter.limit('a', 1.5)).toThrow(RangeError);
        await expect(limiter.limit('a').wait(-1)).rejects.toThrow(RangeError);
        await expect(limiter.limit('a').wait(Number.NaN)).rejects.toThrow(RangeError);
    });
});
