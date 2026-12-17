import { expect } from '@std/expect';
import { describe, it } from 'node:test';
import { FairPubSub, PubSub, type WaitOptions } from '../src/index.ts';

function testSubscriptionCleanup<W>(
    newPubSub: () => {
        readonly subscribers: number;
        subscribe(filter?: (data: string) => boolean): AsyncGenerator<string, void>;
        publish(data: W): number;
        publishOrWait(data: W): Promise<number>;
    },
    newValue: (data: string) => W,
) {
    it('cleans up a subscription returned before its first next', async () => {
        const ps = newPubSub();
        const sub = ps.subscribe();
        expect(ps.subscribers).toBe(1);

        await sub.return();

        expect(ps.subscribers).toBe(0);
        expect(ps.publish(newValue('message'))).toBe(0);
    });

    it('settles a blocked publisher when its subscriber returns', async () => {
        const ps = newPubSub();
        const sub = ps.subscribe();
        expect(ps.publish(newValue('first'))).toBe(1);
        expect((await sub.next()).value).toBe('first');
        expect(ps.publish(newValue('second'))).toBe(1);

        const pending = ps.publishOrWait(newValue('third'));
        let settled = false;
        void pending.then(
            () => { settled = true; },
            () => { settled = true; },
        );
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(settled).toBe(false);

        await sub.return();
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(ps.subscribers).toBe(0);
        expect(settled).toBe(true);
        await expect(pending).resolves.toBe(0);
    });

    it('delivers to remaining subscribers when one closes during a publish', async () => {
        const ps = newPubSub();
        const closing = ps.subscribe();
        const active = ps.subscribe();

        expect(ps.publish(newValue('first'))).toBe(2);
        expect((await closing.next()).value).toBe('first');
        expect((await active.next()).value).toBe('first');
        expect(ps.publish(newValue('second'))).toBe(2);

        const pending = ps.publishOrWait(newValue('third'));
        let settled = false;
        void pending.then(
            () => { settled = true; },
            () => { settled = true; },
        );
        await closing.return();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(settled).toBe(false);

        expect((await active.next()).value).toBe('second');
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(settled).toBe(true);
        await expect(pending).resolves.toBe(1);
        expect((await active.next()).value).toBe('third');
        await active.return();
    });

    it('propagates an InvalidStateError thrown by a filter', async () => {
        const ps = newPubSub();
        const failure = new DOMException('filter failed', 'InvalidStateError');
        const sub = ps.subscribe(() => { throw failure; });

        await expect(ps.publishOrWait(newValue('message'))).rejects.toBe(failure);
        await sub.return();
    });

    for (const full of [false, true]) {
        it(`propagates filter RangeErrors when the subscriber queue is ${full ? 'full' : 'not full'}`, async () => {
            const ps = newPubSub();
            const failure = new RangeError('filter failed');
            const sub = ps.subscribe((data) => {
                if (data === 'bad') {
                    throw failure;
                }
                return true;
            });
            if (full) {
                expect(ps.publish(newValue('first'))).toBe(1);
            }

            let thrown: unknown;
            try {
                ps.publish(newValue('bad'));
            } catch (error) {
                thrown = error;
            }

            await sub.return();
            expect(thrown).toBe(failure);
        });
    }

    for (const method of ['publish', 'publishOrWait'] as const) {
        it(`does not deliver to any subscriber when a filter throws in ${method}`, async () => {
            const ps = newPubSub();
            const failure = new Error('filter failed');
            const healthy = ps.subscribe();
            const failing = ps.subscribe((data) => {
                if (data === 'bad') {
                    throw failure;
                }
                return false;
            });

            await expect((async () => ps[method](newValue('bad')))()).rejects.toBe(failure);

            expect(ps.publish(newValue('next'))).toBe(1);
            expect((await healthy.next()).value).toBe('next');
            await Promise.all([healthy.return(), failing.return()]);
        });
    }

    it('does not publish to a full subscriber queue', async () => {
        const ps = newPubSub();
        const sub = ps.subscribe();

        expect(ps.publish(newValue('first'))).toBe(1);
        expect(ps.publish(newValue('second'))).toBe(0);
        await sub.return();
    });

    it('waits for a pending next before returning a subscription', async () => {
        const ps = newPubSub();
        const sub = ps.subscribe();
        const next = sub.next();
        let nextSettled = false;
        void next.then(
            () => { nextSettled = true; },
            () => { nextSettled = true; },
        );

        const returning = sub.return();
        let returnSettled = false;
        void returning.then(
            () => { returnSettled = true; },
            () => { returnSettled = true; },
        );
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(nextSettled).toBe(false);
        expect(returnSettled).toBe(false);
        expect(ps.subscribers).toBe(1);

        expect(ps.publish(newValue('message'))).toBe(1);
        expect(await next).toEqual({ value: 'message', done: false });
        expect(await returning).toEqual({ value: undefined, done: true });
        expect(ps.subscribers).toBe(0);
    });
}

function testPubSubCloseAndCancellation<W>(
    newPubSub: (capacity: number) => {
        readonly closed: boolean;
        readonly subscribers: number;
        close(reason?: unknown): void;
        subscribe(filter?: ((data: string) => boolean) | number | WaitOptions, timeout?: number | WaitOptions): AsyncGenerator<string | undefined, void>;
        publish(data: W): number;
        publishOrWait(data: W, options?: number | WaitOptions): Promise<number>;
        throwIfClosed(): void;
    },
    newValue: (data: string) => W,
) {
    it('closes subscriptions normally after draining queued messages', async () => {
        const ps = newPubSub(2);
        const sub = ps.subscribe();

        expect(ps.publish(newValue('first'))).toBe(1);
        expect(ps.publish(newValue('second'))).toBe(1);
        ps.close();

        expect(ps.closed).toBe(true);
        expect((await sub.next()).value).toBe('first');
        expect((await sub.next()).value).toBe('second');
        expect(await sub.next()).toEqual({ value: undefined, done: true });
        expect(ps.subscribers).toBe(0);
    });

    it('rejects publishing and new subscriptions with its close reason', async () => {
        const ps = newPubSub(1);
        const reason = new Error('topic shutdown');
        ps.close(reason);

        expect(() => ps.publish(newValue('message'))).toThrow(reason);
        await expect(ps.publishOrWait(newValue('message'))).rejects.toBe(reason);
        ps.close(new Error('ignored second close'));
        expect(() => ps.throwIfClosed()).toThrow(reason);
        const sub = ps.subscribe();
        await new Promise<void>((resolve) => setImmediate(resolve));
        await expect(sub.next()).rejects.toBe(reason);
        expect(ps.subscribers).toBe(0);
    });

    it('rejects for-await iteration when subscribing to an already closed topic', async () => {
        const ps = newPubSub(1);
        ps.close(NaN);

        await expect((async () => {
            for await (const _value of ps.subscribe()) {
                throw new Error('A closed topic must not yield messages');
            }
        })()).rejects.toBe(NaN);
        expect(ps.subscribers).toBe(0);
    });

    for (const method of ['publish', 'publishOrWait'] as const) {
        it(`throws the close reason when a filter closes the topic during ${method}`, async () => {
            const ps = newPubSub(1);
            const reason = new Error('topic shutdown');
            const sub = ps.subscribe(() => {
                ps.close(reason);
                return false;
            });

            await expect((async () => ps[method](newValue('message')))()).rejects.toBe(reason);
            expect(ps.closed).toBe(true);
            expect(await sub.next()).toEqual({ value: undefined, done: true });
        });
    }

    it('rejects a blocked publisher with the topic close reason', async () => {
        const ps = newPubSub(1);
        const sub = ps.subscribe();
        const reason = new Error('topic shutdown');
        expect(ps.publish(newValue('first'))).toBe(1);
        const pending = ps.publishOrWait(newValue('second'));

        ps.close(reason);
        await expect(pending).rejects.toBe(reason);
        expect((await sub.next()).value).toBe('first');
        expect(await sub.next()).toEqual({ value: undefined, done: true });
    });

    it('preserves the topic close reason for a blocked publisher when the subscriber exits concurrently', async () => {
        const ps = newPubSub(1);
        const reason = new Error('topic shutdown');
        let pending!: Promise<number | undefined>;

        {
            await using _sub = ps.subscribe();
            expect(ps.publish(newValue('first'))).toBe(1);
            pending = ps.publishOrWait(newValue('second'));
            ps.close(reason);
        }

        await expect(pending).rejects.toBe(reason);
    });

    it('aborts a blocked publisher without closing the topic', async () => {
        const ps = newPubSub(1);
        const sub = ps.subscribe();
        const ac = new AbortController();
        const reason = new Error('publish cancelled');

        expect(ps.publish(newValue('first'))).toBe(1);
        await expect(ps.publishOrWait(newValue('second'), { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);

        const pending = ps.publishOrWait(newValue('second'), { signal: ac.signal });
        ac.abort(reason);
        await expect(pending).rejects.toBe(reason);
        expect(ps.closed).toBe(false);
        expect((await sub.next()).value).toBe('first');
        await sub.return();
    });

    it('aborts subscriptions and removes them from the topic', async () => {
        const ps = newPubSub(1);
        const ac = new AbortController();
        const reason = new Error('subscription cancelled');
        const sub = ps.subscribe({ signal: ac.signal });
        const pending = sub.next();

        ac.abort(reason);
        await expect(pending).rejects.toBe(reason);
        expect(ps.subscribers).toBe(0);
        expect(ps.publish(newValue('message'))).toBe(0);
    });

    it('does not block a subscription whose signal is already aborted', async () => {
        const ps = newPubSub(1);
        const reason = new Error('subscription cancelled');
        const sub = ps.subscribe({ signal: AbortSignal.abort(reason) });

        await expect(sub.next()).rejects.toBe(reason);
        expect(ps.subscribers).toBe(0);
    });

    it('ends normally when the topic closes before the signal aborts with the same reason', async () => {
        const ps = newPubSub(1);
        const ac = new AbortController();
        const reason = new Error('shutdown');
        const sub = ps.subscribe({ signal: ac.signal });
        const pending = sub.next();

        ps.close(reason);
        ac.abort(reason);

        await expect(pending).resolves.toEqual({ value: undefined, done: true });
        expect(ps.subscribers).toBe(0);
    });

    it('ends normally when closed with NaN', async () => {
        const ps = newPubSub(1);
        const sub = ps.subscribe();
        const pending = sub.next();

        ps.close(NaN);

        await expect(pending).resolves.toEqual({ value: undefined, done: true });
        expect(ps.subscribers).toBe(0);
    });

    it('does not confuse an abort reason with the topic close marker', async () => {
        const ps = newPubSub(1);
        const ac = new AbortController();
        const reason = new Error('same reason');
        const sub = ps.subscribe({ signal: ac.signal });
        const pending = sub.next();

        ac.abort(reason);
        ps.close(reason);

        await expect(pending).rejects.toBe(reason);
        expect(ps.subscribers).toBe(0);
    });
}

function testPubSubRetain<W>(
    newPubSub: (capacity: number) => {
        subscribe(filter?: (data: string) => boolean): AsyncGenerator<string, void>;
        publish(data: W): number;
        publishOrWait(data: W): Promise<number>;
        retain(keep: (data: string) => boolean): number;
    },
    newValue: (data: string) => W,
) {
    it('retains buffered messages across subscriptions and wakes blocked publishers', async () => {
        const ps = newPubSub(2);
        const first = ps.subscribe();
        const second = ps.subscribe();

        expect(ps.publish(newValue('remove'))).toBe(2);
        expect(ps.publish(newValue('keep'))).toBe(2);

        const pending = ps.publishOrWait(newValue('last'));
        await new Promise<void>((resolve) => setImmediate(resolve));

        expect(ps.retain((data) => data !== 'remove')).toBe(2);
        expect(await pending).toBe(2);
        expect((await first.next()).value).toBe('keep');
        expect((await first.next()).value).toBe('last');
        expect((await second.next()).value).toBe('keep');
        expect((await second.next()).value).toBe('last');

        await Promise.all([first.return(), second.return()]);
    });
}

describe('PubSub', () => {
    testSubscriptionCleanup(() => new PubSub<string>(1), (data) => data);
    testPubSubCloseAndCancellation((capacity) => new PubSub<string>(capacity), (data) => data);
    testPubSubRetain((capacity) => new PubSub<string>(capacity), (data) => data);

    it('rejects invalid capacities', () => {
        for (const capacity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(() => new PubSub<string>(capacity)).toThrow(RangeError);
        }
    });

    it('accepts an explicit undefined timeout with a filter', async () => {
        const ps = new PubSub<string>();
        const sub = ps.subscribe(() => true, undefined);

        expect(ps.subscribers).toBe(1);
        await sub.return();
        expect(ps.subscribers).toBe(0);
    });

    it('accepts a timeout variable typed number or undefined', async () => {
        const ps = new PubSub<string>();
        const timeout: number | undefined = undefined;
        const sub = ps.subscribe(timeout);

        await sub.return();
    });

    it('rejects undefined', async () => {
        const ps = new PubSub<string>();
        ps.subscribe();

        expect(() => ps.publish(undefined!)).toThrow(TypeError);
        expect(() => ps.publish(undefined!)).toThrow(`Queue cannot contain 'undefined' elements`);
        const result = ps.publishOrWait(undefined!);
        await expect(result).rejects.toThrow(TypeError);
        await expect(result).rejects.toThrow(`Queue cannot contain 'undefined' elements`);
    });

    it('cleans up subscriptions', async () => {
        const ps = new PubSub<string>();
        const s1 = ps.subscribe(100);

        const start = performance.now();
        const i1 = await s1.next();
        expect(i1.done).toBe(false);
        expect(i1.value).toBe(undefined);
        expect(performance.now() >= start + 100).toBe(true);

        expect(ps.subscribers).toBe(1);

        const s2 = ps.subscribe(100);
        await(s2.next());

        expect(ps.subscribers).toBe(2);

        await s2.return();

        expect(ps.subscribers).toBe(1);

        await s1.return();

        const i2 = await s1.next();
        expect(i2.done).toBe(true);
        expect(i2.value).toBe(undefined);

        expect(ps.subscribers).toBe(0);
    });

    it('handles capacity without subscribers', () => {
        const ps = new PubSub<string>(2);

        expect(ps.subscribers).toBe(0);

        expect(ps.publish('first')).toBe(0);
        expect(ps.publish('second')).toBe(0);
        expect(ps.publish('third')).toBe(0);
        expect(ps.subscribers).toBe(0);
    });

    it('handles capacity with subscribers', async () => {
        const ps = new PubSub<string>(2);
        const s1 = ps.subscribe(100);

        expect(ps.subscribers).toBe(1);

        const i1 = s1.next();

        // i1 has not yet resolved here (sync code)
        expect(ps.publish('first')).toBe(1);
        expect(ps.publish('second')).toBe(1);
        expect(ps.publish('third')).toBe(0);

        // i1 will resolve and publishOrWait() will work once ...
        expect(await ps.publishOrWait('fourth', 100)).toBe(1);

        const v1 = await i1;
        expect(v1.done).toBe(false);
        expect(v1.value).toBe('first');

        // ... but not twice
        expect(await ps.publishOrWait('fifth', 100)).toBe(0);

        expect((await s1.next()).value).toBe('second');
        expect((await s1.next()).value).toBe('fourth');
        expect((await s1.next()).value).toBe(undefined);
    });

    it('filters messages', async () => {
        const ps = new PubSub<string>();
        const s1 = ps.subscribe();
        const s2 = ps.subscribe((s) => s.length > 3);

        expect(ps.publish('one')).toBe(1);
        expect(await ps.publishOrWait('two')).toBe(1);
        expect(ps.publish('three')).toBe(2);
        expect(await ps.publishOrWait('four')).toBe(2);

        expect((await s1.next()).value).toBe('one');
        expect((await s1.next()).value).toBe('two');
        expect((await s1.next()).value).toBe('three');
        expect((await s1.next()).value).toBe('four');

        expect((await s2.next()).value).toBe('three');
        expect((await s2.next()).value).toBe('four');
    });
});

describe('FairPubSub', () => {
    testSubscriptionCleanup(
        () => new FairPubSub<string>(1),
        (data) => ({ id: 'id', data, size: 1 }),
    );
    testPubSubCloseAndCancellation(
        (capacity) => new FairPubSub<string>(capacity),
        (data) => ({ id: 'id', data, size: 1 }),
    );
    testPubSubRetain(
        (capacity) => new FairPubSub<string>(capacity),
        (data) => ({ id: 'id', data, size: 1 }),
    );

    it('throws when publishing an invalid queue item', async () => {
        const ps = new FairPubSub<string>();
        const sub = ps.subscribe();

        expect(() => ps.publish({ id: 'id', data: 'message', size: -1 })).toThrow(RangeError);
        await sub.return();
    });

    it('propagates invalid queue item errors', async () => {
        const ps = new FairPubSub<string>();
        const sub = ps.subscribe();

        await expect(ps.publishOrWait({ id: 'id', data: 'message', size: NaN })).rejects.toThrow(RangeError);
        await sub.return();
    });

    it('delivers messages fairly', async () => {
        const ps = new FairPubSub<string>();
        const s1 = ps.subscribe();

        expect(ps.publish({ id: '1', data: 'one',   size: 1 })).toBe(1);
        expect(ps.publish({ id: '1', data: 'two',   size: 1 })).toBe(1);
        expect(ps.publish({ id: '2', data: 'three', size: 1 })).toBe(1);

        expect((await s1.next()).value).toBe('one');
        expect((await s1.next()).value).toBe('three');
        expect((await s1.next()).value).toBe('two');
    });

    it('filters messages', async () => {
        const ps = new FairPubSub<string>();
        const s1 = ps.subscribe((s) => s.length > 3);

        expect(ps.publish({ id: '1', data: 'one', size: 1 })).toBe(0);
        expect(await ps.publishOrWait({ id: '1', data: 'two',   size: 1 })).toBe(0);
        expect(ps.publish({ id: '1', data: 'three', size: 1 })).toBe(1);
        expect(await ps.publishOrWait({ id: '1', data: 'four', size: 1 })).toBe(1);

        expect((await s1.next()).value).toBe('three');
        expect((await s1.next()).value).toBe('four');
    });
});
