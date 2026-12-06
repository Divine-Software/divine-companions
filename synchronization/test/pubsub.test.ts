import { expect } from 'expect';
import { describe, it } from 'node:test';
import { PubSub, FairPubSub } from '../src';

describe('PubSub', () => {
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

        const start = Date.now();
        const i1 = await s1.next();
        expect(i1.done).toBe(false);
        expect(i1.value).toBe(undefined);
        expect(Date.now() >= start + 100).toBe(true);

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
