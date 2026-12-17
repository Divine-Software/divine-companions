import { expect } from '@std/expect';
import { describe, it } from 'node:test';
import { Condition } from '../src/condition.ts';
import { Barrier, Lightswitch, ReadWriteLock } from '../src/extras.ts';
import { Fiber, FiberLocal } from '../src/fiber.ts';
import { FIBER_STATE } from '../src/private/fiber.ts';
import { PubSub } from '../src/pubsub.ts';
import { Queue } from '../src/queue.ts';
import { RateLimiter } from '../src/rate-limiter.ts';
import { Mutex, Semaphore } from '../src/semaphore.ts';

describe('Fiber', () => {
    it('runs once and exposes a single result promise', async () => {
        const fiber = new Fiber(async (text: string, count: number) => {
            expect(Fiber.current).toBe(fiber);
            expect(fiber.result).toBeInstanceOf(Promise);
            expect(() => fiber.start(text, count)).toThrow(RangeError);
            await Promise.resolve();
            expect(Fiber.current).toBe(fiber);
            return text.repeat(count);
        });

        expect(fiber.status).toBe('pending');
        expect(fiber.result).toBeUndefined();
        expect(() => fiber.signal).toThrow(RangeError);

        const result: Promise<string> = fiber.start('x', 3);
        expect(fiber.status).toBe('running');
        expect(fiber.result).toBe(result);
        expect(Fiber.current).toBeUndefined();

        expect(await result).toBe('xxx');
        expect(fiber.status).toBe('completed');
        expect(fiber.result).toBe(result);
        expect(() => fiber.start('x', 3)).toThrow(RangeError);
    });

    it('reports synchronous throws and async rejections through the result', async () => {
        const failure = new Error('entry failed');
        const fail = () => { throw failure; };

        for (const entry of [fail, async () => fail()]) {
            const fiber = new Fiber(entry);
            const result = fiber.start();

            expect(fiber.result).toBe(result);
            await expect(fiber.result).rejects.toBe(failure);
            expect(fiber.status).toBe('failed');
            expect(() => fiber.start()).toThrow(RangeError);
        }
    });

    it('propagates abort signals through ancestors even after an intermediate parent completes', async () => {
        const reason = new Error('shutdown');
        let releaseChild!: () => void;
        let childFiber!: Fiber<[], void>;

        const grandparent = new Fiber(async () => {
            const parent = new Fiber(() => {
                childFiber = new Fiber(async () => {
                    await new Promise<void>((resolve) => { releaseChild = resolve; });
                });
                void childFiber.start();
            });
            await parent.start();
            expect(parent.status).toBe('completed');

            const childSignal = childFiber.signal;
            expect(childSignal.aborted).toBe(false);
            grandparent.abort(reason);
            expect(grandparent.signal.aborted).toBe(true);
            expect(grandparent.signal.reason).toBe(reason);
            expect(childSignal.aborted).toBe(true);
            expect(childSignal.reason).toBe(reason);

            releaseChild();
            await childFiber.result;
        });

        await grandparent.start();
    });

    it('aborts before start without invoking mainFn and reports aborted status', async () => {
        const reason = new Error('cancelled early');
        let ran = false;
        const fiber = new Fiber(() => {
            ran = true;
            return 1;
        });

        fiber.abort(reason);
        expect(fiber.status).toBe('aborted');
        expect(fiber.signal.aborted).toBe(true);
        expect(fiber.signal.reason).toBe(reason);
        await expect(fiber.start()).rejects.toBe(reason);
        expect(ran).toBe(false);
        expect(fiber.status).toBe('aborted');
        expect(() => fiber.start()).toThrow(RangeError);
    });

    it('cancels Condition and RateLimiter waits via ambient fiber abort and honors { fiberSignal: false }', async () => {
        const cond = new Condition();
        const cleanupCond = new Condition();
        const limiter = new RateLimiter({ limit: 1, period: 10_000 });
        const reason = new Error('stop');
        let cleanupCompleted = false;

        // Exhaust the rate limiter so the fiber must wait
        expect(limiter.limit('k').take()).toBeDefined();

        const condFiber = new Fiber(async () => {
            try {
                await cond.wait();
            } finally {
                // Ambient wait while already aborted rejects immediately via FiberSignal.throwIfAborted()
                await expect(cond.wait()).rejects.toBe(reason);

                // Opt out of ambient fiber abort for cleanup
                setTimeout(() => cleanupCond.notify(), 0);
                cleanupCompleted = await cleanupCond.wait({ fiberSignal: false });
            }
        });

        const condPromise = condFiber.start();
        setTimeout(() => condFiber.abort(reason), 0);
        await expect(condPromise).rejects.toBe(reason);
        expect(condFiber.status).toBe('aborted');
        expect(cleanupCompleted).toBe(true);

        const rateFiber = new Fiber(async () => {
            await limiter.limit('k').wait();
        });

        const ratePromise = rateFiber.start();
        setTimeout(() => rateFiber.abort(reason), 0);
        await expect(ratePromise).rejects.toBe(reason);
        expect(rateFiber.status).toBe('aborted');

        // Explicit signal still works alongside ambient fiber abort
        const explicit = new AbortController();
        const explicitReason = new Error('explicit');
        const explicitFiber = new Fiber(async () => {
            await cond.wait({ signal: explicit.signal });
        });

        const explicitPromise = explicitFiber.start();
        setTimeout(() => explicit.abort(explicitReason), 0);
        await expect(explicitPromise).rejects.toBe(explicitReason);
        expect(explicitFiber.status).toBe('failed');
    });

    it('closes running, failing, and pending fibers and supports await using', async () => {
        const cond = new Condition();

        // Pending fiber: marks aborted and resolves immediately
        const pending = new Fiber(() => 1);
        await pending.close();
        expect(pending.status).toBe('aborted');
        expect(pending.signal.aborted).toBe(true);
        await expect(pending.start()).rejects.toMatchObject({ name: 'InvalidStateError' });
        expect(pending.status).toBe('aborted');

        // Running fiber: aborts and swallows the abort rejection
        const running = new Fiber(async () => {
            await cond.wait();
        });
        void running.start();
        await running.close();
        expect(running.status).toBe('aborted');

        // Failing fiber: rethrows non-abort error during cleanup
        const cleanupError = new Error('cleanup failed');
        const failing = new Fiber(async () => {
            try {
                await cond.wait();
            } finally {
                throw cleanupError;
            }
        });
        void failing.start();
        await Promise.resolve();
        await expect(failing.close()).rejects.toBe(cleanupError);
        expect(failing.status).toBe('failed');

        // Async disposal via `await using`
        let disposedFiber!: Fiber<[], void>;
        {
            await using scoped = new Fiber(async () => {
                await cond.wait();
            });
            disposedFiber = scoped;
            void scoped.start();
        }
        expect(disposedFiber.status).toBe('aborted');
    });

    it('treats falsy abort reasons as aborted', async () => {
        for (const reason of [0, '', null, false]) {
            const fiber = new Fiber(() => 'unreachable');
            fiber.abort(reason);
            await expect(fiber.start()).rejects.toBe(reason);
            expect(fiber.status).toBe('aborted');
            expect(fiber.signal.aborted).toBe(true);
            expect(fiber.signal.reason).toBe(reason);
        }
    });

    it('immediately aborts a child started from an already-aborted parent', async () => {
        const reason = new Error('parent aborted');
        let childRan = false;

        const parent = new Fiber(async () => {
            parent.abort(reason);
            const child = new Fiber(() => {
                childRan = true;
                return 1;
            });

            await expect(child.start()).rejects.toBe(reason);
            expect(childRan).toBe(false);
            expect(child.status).toBe('aborted');
        });

        await parent.start();
    });

    it('preserves fiber context across contended Mutex.protect, Queue.shiftOrWait, and PubSub.subscribe', async () => {
        const local = new FiberLocal(() => 0);
        const mutex = new Mutex();
        const queue = new Queue<number>();
        const pubsub = new PubSub<string>();
        const reason = new Error('stop-sub');

        // Contended Mutex.protect() preserves Fiber.current and FiberLocal in callback
        await mutex.lock();
        const mutexFiber = new Fiber(async () => {
            local.set(7);
            return mutex.protect(() => {
                expect(Fiber.current).toBe(mutexFiber);
                return local.get();
            });
        });
        const mutexPromise = mutexFiber.start();
        setTimeout(() => mutex.unlock(), 0);
        expect(await mutexPromise).toBe(7);

        // Multi-iteration Queue.shiftOrWait() preserves Fiber.current in accept predicate
        const queueFiber = new Fiber(async () => {
            local.set(11);
            return queue.shiftOrWait({
                accept: (value) => {
                    expect(Fiber.current).toBe(queueFiber);
                    expect(local.get()).toBe(11);
                    return value === 2;
                },
            });
        });
        const queuePromise = queueFiber.start();
        setTimeout(() => queue.push(1), 0);
        setTimeout(() => queue.push(2), 10);
        expect(await queuePromise).toBe(2);

        // PubSub.subscribe() observes ambient fiber cancellation
        const subFiber = new Fiber(async () => {
            await using sub = pubsub.subscribe();
            await sub.next();
        });
        const subPromise = subFiber.start();
        setTimeout(() => subFiber.abort(reason), 0);
        await expect(subPromise).rejects.toBe(reason);
        expect(subFiber.status).toBe('aborted');
        expect(pubsub.subscribers).toBe(0);
    });

    it('does not corrupt Barrier, Lightswitch, or ReadWriteLock when a waiting fiber aborts', async () => {
        // Barrier: aborting a waiting fiber does not corrupt party counters
        const barrier = new Barrier(2);
        const barrierFiber = new Fiber(() => barrier.wait());
        const barrierPromise = barrierFiber.start();
        await Promise.resolve();
        barrierFiber.abort(new Error('cancel-barrier'));
        await barrier.wait();
        await barrierPromise;
        await Promise.all([barrier.wait(), barrier.wait()]);

        // Lightswitch: aborting the first waiting fiber does not reject other callers
        const sem = new Semaphore(0);
        const lightswitch = new Lightswitch(sem);
        const lsFiber = new Fiber(async () => {
            using _guard = await lightswitch.acquire();
        });
        const lsPromise = lsFiber.start();
        await Promise.resolve();
        const outsideGuardPromise = lightswitch.acquire();
        lsFiber.abort(new Error('cancel-ls'));
        sem.signal();
        await lsPromise;
        using _outsideGuard = await outsideGuardPromise;

        // ReadWriteLock: aborting a waiting writer does not deadlock the turnstile
        const rw = new ReadWriteLock();
        const reader = await rw.acquireReader();
        const writerFiber = new Fiber(async () => {
            using _w = await rw.acquireWriter();
        });
        const writerPromise = writerFiber.start();
        await Promise.resolve();
        writerFiber.abort(new Error('cancel-writer'));
        reader[Symbol.dispose]();
        await writerPromise;
        using _nextReader = await rw.acquireReader();
    });

    it('detaches fiber.signal on completion and does not mutate completed signal on close()', async () => {
        // Completed child fibers that read Fiber.current.signal must not leak in parent abortListeners
        let childSignal!: AbortSignal;
        const parent = new Fiber(async () => {
            for (let i = 0; i < 5; ++i) {
                const child = new Fiber(async () => {
                    childSignal = Fiber.current!.signal;
                    await Promise.resolve();
                });
                await child.start();
            }

            const pState = (parent as unknown as { [FIBER_STATE]: { abortListeners?: Set<unknown> } })[FIBER_STATE];
            expect(pState.abortListeners?.size ?? 0).toBe(0);
        });
        await parent.start();
        expect(childSignal.aborted).toBe(false);

        // Exiting await using after normal completion keeps signal unaborted while still cancelling stray children
        let completedFiber!: Fiber<[], void>;
        let completedSignal!: AbortSignal;
        let strayChild!: Fiber<[], Promise<true>>;
        {
            await using f = new Fiber(() => {
                completedSignal = Fiber.current!.signal;
                strayChild = new Fiber(() => new Condition().wait());
                void strayChild.start();
            });
            completedFiber = f;
            await f.start();
            expect(f.status).toBe('completed');
        }

        expect(completedSignal.aborted).toBe(false);
        expect(completedFiber.signal.aborted).toBe(false);
        await expect(strayChild.result).rejects.toMatchObject({ name: 'InvalidStateError' });
        expect(strayChild.status).toBe('aborted');
    });

    it('tracks PubSub.subscribe() abort on the iterating fiber without leaking on the creator fiber', async () => {
        const shutdown = new Error('shutdown');
        const ps = new PubSub<string>();

        // 1. Subscribing inside a short-lived parent fiber does not pin it in grandparent's abortListeners
        let sub!: AsyncGenerator<string, void>;
        const grandparent = new Fiber(async () => {
            const creator = new Fiber(() => {
                sub = ps.subscribe();
            });
            await creator.start();

            const gpState = (grandparent as unknown as { [FIBER_STATE]: { abortListeners?: Set<unknown> } })[FIBER_STATE];
            expect(gpState.abortListeners?.size ?? 0).toBe(0);
        });
        await grandparent.start();

        // 2. Consumer fiber aborted with the same reason as ps.close() does not swallow the abort or drop buffered messages
        ps.publish('important-msg');
        ps.close(shutdown);

        const consumer = new Fiber(async () => {
            consumer.abort(shutdown);
            const received: string[] = [];
            for await (const msg of sub) {
                received.push(msg);
            }
            return received;
        });
        await expect(consumer.start()).rejects.toBe(shutdown);
        expect(consumer.status).toBe('aborted');
        expect(ps.subscribers).toBe(0);
    });

    it('returns undefined for Fiber.current and ignores settled fiber signals in detached callbacks', async () => {
        const local = new FiberLocal(() => 1);
        const cond = new Condition();
        let afterUsing!: Promise<void>;

        {
            await using f = new Fiber(() => {
                local.set(42);
                afterUsing = new Promise((resolve, reject) => {
                    setTimeout(async () => {
                        try {
                            expect(Fiber.current).toBeUndefined();
                            expect(local.tryGet()).toBeUndefined();
                            expect(() => local.get()).toThrow(RangeError);
                            expect(await cond.wait(10)).toBe(false);
                            expect(await new Fiber(() => local.get()).start()).toBe(1);
                            resolve();
                        } catch (err) {
                            reject(err);
                        }
                    }, 0);
                });
            });
            await f.start();
        }

        await afterUsing;

        let afterAbort!: Promise<void>;
        const reason = new Error('stopped');
        const aborted = new Fiber(async () => {
            afterAbort = new Promise((resolve, reject) => {
                setTimeout(async () => {
                    try {
                        expect(Fiber.current).toBeUndefined();
                        expect(await cond.wait(10)).toBe(false);
                        resolve();
                    } catch (err) {
                        reject(err);
                    }
                }, 10);
            });
            await cond.wait();
        });
        const abortedPromise = aborted.start();
        await Promise.resolve();
        aborted.abort(reason);
        await expect(abortedPromise).rejects.toBe(reason);
        await afterAbort;
    });

    it('does not abort a completed fiber signal when the parent aborts before the next microtask', async () => {
        const reason = new Error('stop');
        let child!: Fiber<[], string>;

        const parent = new Fiber(async () => {
            child = new Fiber(() => {
                void child.signal;
                return 'ok';
            });

            const p = child.start();
            while (child.status === 'running') {
                await Promise.resolve();
            }
            expect(child.status).toBe('completed');
            parent.abort(reason);
            expect(await p).toBe('ok');
        });

        await parent.start();
        expect(child.status).toBe('completed');
        expect(child.signal.aborted).toBe(false);
        expect(child.signal.reason).toBeUndefined();
    });

    it('validates constructor arguments and Fiber.enable()', () => {
        expect(() => new Fiber(null as never)).toThrow(TypeError);
        expect(() => new FiberLocal(null as never)).toThrow(TypeError);
        expect(() => Fiber.enable('invalid' as 'node')).toThrow(TypeError);
        expect(() => Fiber.enable('node')).toThrow(/Fibers already enabled/);
        expect(() => Fiber.enable('zone')).toThrow(/Fibers already enabled/);
    });

    if (typeof (globalThis as { Zone?: { current?: { fork?: unknown } } }).Zone?.current?.fork === 'function') {
        it('preserves context across Zone.current.fork and rejects native async entries', async () => {
            const Zone = (globalThis as unknown as { Zone: { current: { fork(spec: { name: string }): { run<T>(fn: () => T): T } } } }).Zone;
            const local = new FiberLocal(() => 0, 'zone-local', true);

            const fiber = new Fiber(async () => {
                local.set(42);
                await new Promise<void>((resolve) => setTimeout(resolve, 0));
                return Zone.current.fork({ name: 'helper' }).run(() => {
                    expect(Fiber.current).toBe(fiber);
                    return local.get();
                });
            });

            expect(await fiber.start()).toBe(42);

            const nativeAsync = new Function('return async () => 1')() as () => Promise<number>;
            const invalid = new Fiber(nativeAsync);
            expect(() => invalid.start()).toThrow(/downcompile to ES2016 or earlier/);
            expect(invalid.status).toBe('failed');
        });
    }
});

describe('FiberLocal', () => {
    it('exposes name and recursive metadata and supports tryGet outside and inside fibers', async () => {
        const named = new FiberLocal(() => 10, 'request-id', true);
        const unnamed = new FiberLocal(() => 20);

        expect(named.name).toBe('request-id');
        expect(named.recursive).toBe(true);
        expect(unnamed.name).toBeUndefined();
        expect(unnamed.recursive).toBe(false);
        expect(named.tryGet()).toBeUndefined();

        let detachedTryGet!: Promise<number | undefined>;
        await new Fiber(() => {
            expect(named.tryGet()).toBe(10);
            named.set(99);
            expect(named.tryGet()).toBe(99);
            detachedTryGet = new Promise((resolve) => {
                setTimeout(() => resolve(named.tryGet()), 0);
            });
        }).start();

        expect(await detachedTryGet).toBeUndefined();
    });

    it('snapshots recursive locals from the starter at start and isolates non-recursive locals', async () => {
        const inherited = new FiberLocal(() => 0, 'inherited', true);
        const isolated = new FiberLocal(() => 0);
        const child = await new Fiber(() => {
            inherited.set(1);
            return new Fiber(async () => {
                await Promise.resolve();
                expect(inherited.get()).toBe(2);
                expect(isolated.get()).toBe(0);
                inherited.set(4);
                isolated.set(4);
                expect(inherited.get()).toBe(4);
                expect(isolated.get()).toBe(4);
            });
        }).start();

        const starter = new Fiber(async () => {
            inherited.set(2);
            isolated.set(2);
            const result = child.start();
            inherited.set(3);
            await result;
            expect(Fiber.current).toBe(starter);
            expect(inherited.get()).toBe(3);
            expect(isolated.get()).toBe(2);
        });
        await starter.start();
    });

    it('rejects access outside a fiber and after fiber completion', async () => {
        const local = new FiberLocal(() => 0);

        expect(() => local.get()).toThrow(RangeError);
        expect(() => local.set(1)).toThrow(RangeError);

        let detachedCheck!: Promise<void>;
        await new Fiber(() => {
            local.set(1);
            detachedCheck = new Promise((resolve) => {
                setTimeout(() => {
                    expect(() => local.get()).toThrow(RangeError);
                    expect(() => local.set(2)).toThrow(RangeError);
                    resolve();
                }, 0);
            });
        }).start();

        await detachedCheck;
    });

    it('preserves undefined initializer and setter values without re-initializing', async () => {
        let initCalls = 0;
        const local = new FiberLocal<number | undefined>(() => {
            initCalls++;
            return undefined;
        });

        await new Fiber(() => {
            expect(local.get()).toBeUndefined();
            expect(local.get()).toBeUndefined();
            expect(initCalls).toBe(1);
            local.set(0);
            expect(local.get()).toBe(0);
            local.set(undefined);
            expect(local.get()).toBeUndefined();
            expect(initCalls).toBe(1);
        }).start();
    });

    it('supports FiberOptions with name and external AbortSignal', async () => {
        const ac     = new AbortController();
        const reason = new Error('client disconnected');
        const cond   = new Condition();

        const fiber = new Fiber(async () => {
            expect(Fiber.current?.name).toBe('req-1');
            await cond.wait();
        }, { name: 'req-1', signal: ac.signal });

        const p = fiber.start();
        await Promise.resolve();
        ac.abort(reason);

        await expect(p).rejects.toBe(reason);
        expect(fiber.status).toBe('aborted');
    });

    it('rejects start() immediately without running entry if external signal is already aborted', async () => {
        const ac     = new AbortController();
        const reason = new Error('already aborted');
        let   ran    = false;

        ac.abort(reason);

        const fiber = new Fiber(() => {
            ran = true;
        }, { signal: ac.signal });

        await expect(fiber.start()).rejects.toBe(reason);
        expect(ran).toBe(false);
        expect(fiber.status).toBe('aborted');
    });

    it('detaches from parent fiber cancellation when { fiberSignal: false } is passed while still honoring external signal', async () => {
        const cond   = new Condition();
        const ac     = new AbortController();
        const reason = new Error('shutdown');
        let   child!: Fiber<[], Promise<string>>;

        const parent = new Fiber(async () => {
            child = new Fiber(async () => {
                await cond.wait();
                return 'survived';
            }, { name: 'detached', fiberSignal: false, signal: ac.signal });

            void child.start();
            await cond.wait();
        });

        const pp = parent.start();
        await Promise.resolve();
        await Promise.resolve();

        parent.abort(new Error('parent aborted'));
        await expect(pp).rejects.toThrow('parent aborted');

        expect(child.status).toBe('running');
        ac.abort(reason);
        await expect(child.result).rejects.toBe(reason);
        expect(child.status).toBe('aborted');
    });
});
