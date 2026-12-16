// Runs compiled `node:test` suites in headless Chromium via esbuild + Playwright.
import * as esbuild from 'esbuild';
import { globSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';

const NODE_TEST_SHIM = `
if (typeof globalThis.setImmediate !== 'function') {
    globalThis.setImmediate = (fn, ...args) => setTimeout(fn, 0, ...args);
}

const rootSuite = { name: '', suites: [], tests: [] };
let currentSuite = rootSuite;

function parseTestArgs(name, optionsOrFn, maybeFn) {
    if (typeof optionsOrFn === 'function') {
        return { name, options: {}, fn: optionsOrFn };
    }
    return { name, options: optionsOrFn ?? {}, fn: maybeFn };
}

function createSuite(name, optionsOrFn, maybeFn, skip = false) {
    const parsed = parseTestArgs(name, optionsOrFn, maybeFn);
    const suite = { name: parsed.name, suites: [], tests: [], skip: skip || Boolean(parsed.options.skip) };
    currentSuite.suites.push(suite);
    const prev = currentSuite;
    currentSuite = suite;
    try {
        parsed.fn();
    } finally {
        currentSuite = prev;
    }
}

export function describe(name, optionsOrFn, maybeFn) {
    createSuite(name, optionsOrFn, maybeFn, false);
}
describe.skip = (name, optionsOrFn, maybeFn) => createSuite(name, optionsOrFn, maybeFn, true);

export function it(name, optionsOrFn, maybeFn) {
    const parsed = parseTestArgs(name, optionsOrFn, maybeFn);
    currentSuite.tests.push({
        name: parsed.name,
        fn: parsed.fn,
        skip: Boolean(parsed.options.skip),
        timeout: parsed.options.timeout,
    });
}
it.skip = (name, optionsOrFn, maybeFn) => {
    const parsed = parseTestArgs(name, optionsOrFn, maybeFn);
    currentSuite.tests.push({ name: parsed.name, fn: parsed.fn, skip: true, timeout: parsed.options.timeout });
};

export const test = it;

function createTestContext() {
    const cleanups = [];

    const mock = {
        method(obj, key, impl) {
            const hasOwn = Object.prototype.hasOwnProperty.call(obj, key);
            const originalDesc = Object.getOwnPropertyDescriptor(obj, key);
            const originalFn = obj[key];
            const calls = [];

            let restored = false;
            const restore = () => {
                if (restored) {
                    return;
                }
                restored = true;
                if (hasOwn && originalDesc) {
                    Object.defineProperty(obj, key, originalDesc);
                } else {
                    delete obj[key];
                }
            };

            const wrapper = function (...args) {
                calls.push({ arguments: args, this: this });
                return (impl ?? originalFn).apply(this, args);
            };
            wrapper.mock = {
                calls,
                callCount: () => calls.length,
                restore,
            };

            Object.defineProperty(obj, key, {
                value: wrapper,
                configurable: true,
                writable: true,
                enumerable: originalDesc ? originalDesc.enumerable : true,
            });

            cleanups.push(restore);

            return wrapper;
        },

        timers: {
            _enabled: false,
            _now: 0,
            _nextId: 1,
            _timers: new Map(),

            enable(options = {}) {
                if (this._enabled) {
                    return;
                }
                this._enabled = true;
                this._now = 0;
                this._nextId = 1;
                this._timers.clear();

                const apis = new Set(options.apis ?? ['setTimeout', 'setInterval']);
                const self = this;

                if (apis.has('setInterval')) {
                    const origSetInterval = globalThis.setInterval;
                    const origClearInterval = globalThis.clearInterval;

                    globalThis.setInterval = (fn, delay = 0, ...args) => {
                        const id = self._nextId++;
                        const interval = Math.max(1, Number(delay) || 0);
                        self._timers.set(id, { id, fn, args, interval, next: self._now + interval, repeat: true });
                        return id;
                    };
                    globalThis.clearInterval = (id) => {
                        self._timers.delete(id);
                    };

                    cleanups.push(() => {
                        globalThis.setInterval = origSetInterval;
                        globalThis.clearInterval = origClearInterval;
                        self._timers.clear();
                        self._enabled = false;
                    });
                }

                if (apis.has('setTimeout')) {
                    const origSetTimeout = globalThis.setTimeout;
                    const origClearTimeout = globalThis.clearTimeout;

                    globalThis.setTimeout = (fn, delay = 0, ...args) => {
                        const id = self._nextId++;
                        const ms = Math.max(0, Number(delay) || 0);
                        self._timers.set(id, { id, fn, args, interval: ms, next: self._now + ms, repeat: false });
                        return id;
                    };
                    globalThis.clearTimeout = (id) => {
                        self._timers.delete(id);
                    };

                    cleanups.push(() => {
                        globalThis.setTimeout = origSetTimeout;
                        globalThis.clearTimeout = origClearTimeout;
                        self._timers.clear();
                        self._enabled = false;
                    });
                }
            },

            tick(ms) {
                const target = this._now + ms;
                while (true) {
                    let nextTimer = null;
                    for (const timer of this._timers.values()) {
                        if (timer.next <= target && (!nextTimer || timer.next < nextTimer.next)) {
                            nextTimer = timer;
                        }
                    }
                    if (!nextTimer) {
                        break;
                    }
                    this._now = nextTimer.next;
                    if (nextTimer.repeat) {
                        nextTimer.next += nextTimer.interval;
                    } else {
                        this._timers.delete(nextTimer.id);
                    }
                    nextTimer.fn(...nextTimer.args);
                }
                this._now = target;
            },
        },
    };

    return {
        context: { mock },
        cleanup() {
            while (cleanups.length > 0) {
                cleanups.pop()();
            }
        },
    };
}

globalThis.__runBrowserTests = async function (timeoutMs = 5000) {
    const summary = { tests: 0, suites: 0, pass: 0, fail: 0, skipped: 0, failures: [] };

    async function runSuite(suite, depth, skippedAncestor) {
        const isSkipped = skippedAncestor || suite.skip;
        if (suite.name) {
            summary.suites++;
            await globalThis.__report({ type: 'suite:start', name: suite.name, depth });
        }

        for (const t of suite.tests) {
            summary.tests++;
            const fullName = t.name;
            if (isSkipped || t.skip) {
                summary.skipped++;
                await globalThis.__report({ type: 'test:skip', name: fullName, depth: depth + (suite.name ? 1 : 0) });
                continue;
            }

            const { context, cleanup } = createTestContext();
            const start = performance.now();
            const realSetTimeout = globalThis.setTimeout;
            const realClearTimeout = globalThis.clearTimeout;
            let timer;

            const effectiveTimeout = t.timeout ?? timeoutMs;
            try {
                await Promise.race([
                    Promise.resolve().then(() => t.fn(context)),
                    new Promise((_, reject) => {
                        timer = realSetTimeout(() => reject(new Error(\`Test timed out after \${effectiveTimeout}ms\`)), effectiveTimeout);
                    }),
                ]);
                summary.pass++;
                await globalThis.__report({
                    type: 'test:pass',
                    name: fullName,
                    depth: depth + (suite.name ? 1 : 0),
                    durationMs: performance.now() - start,
                });
            } catch (err) {
                summary.fail++;
                const message = err instanceof Error ? (err.stack || err.message) : String(err);
                summary.failures.push({ name: fullName, message });
                await globalThis.__report({
                    type: 'test:fail',
                    name: fullName,
                    depth: depth + (suite.name ? 1 : 0),
                    durationMs: performance.now() - start,
                    message,
                });
            } finally {
                realClearTimeout(timer);
                cleanup();
            }
        }

        for (const child of suite.suites) {
            await runSuite(child, depth + (suite.name ? 1 : 0), isSkipped);
        }
    }

    await runSuite(rootSuite, 0, false);
    return summary;
};
`;

const NODE_EVENTS_SHIM = `
const listenerMap = new WeakMap();
const origAdd = EventTarget.prototype.addEventListener;
const origRemove = EventTarget.prototype.removeEventListener;

EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (listener) {
        let byType = listenerMap.get(this);
        if (!byType) {
            byType = new Map();
            listenerMap.set(this, byType);
        }
        let set = byType.get(type);
        if (!set) {
            set = new Set();
            byType.set(type, set);
        }
        const once = typeof options === 'object' && options !== null && options.once;
        if (once) {
            const wrapped = (...args) => {
                set.delete(listener);
                return typeof listener === 'function' ? listener.apply(this, args) : listener.handleEvent(...args);
            };
            listener.__wrappedOnce = wrapped;
            set.add(listener);
            return origAdd.call(this, type, wrapped, options);
        }
        set.add(listener);
    }
    return origAdd.call(this, type, listener, options);
};

EventTarget.prototype.removeEventListener = function (type, listener, options) {
    const set = listenerMap.get(this)?.get(type);
    if (set && listener) {
        set.delete(listener);
    }
    return origRemove.call(this, type, listener?.__wrappedOnce ?? listener, options);
};

export function getEventListeners(target, type) {
    return [...(listenerMap.get(target)?.get(type) ?? [])];
}
`;

function parseArgs(argv) {
    const patterns = [];
    const preloads = [];
    const excludes = [];
    let target = 'es2022';

    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--preload' && argv[i + 1]) {
            preloads.push(argv[++i]);
        } else if (argv[i] === '--exclude' && argv[i + 1]) {
            excludes.push(argv[++i]);
        } else if (argv[i] === '--target' && argv[i + 1]) {
            target = argv[++i];
        } else {
            patterns.push(argv[i]);
        }
    }

    return { patterns, preloads, excludes, target };
}

async function main() {
    const { patterns, preloads, excludes, target } = parseArgs(process.argv.slice(2));
    const files = patterns
        .flatMap((pattern) => globSync(pattern, excludes.length ? { exclude: excludes } : undefined))
        .map((file) => resolve(file))
        .sort();

    if (files.length === 0) {
        console.error('No test files matched:', patterns.join(' '));
        process.exit(1);
    }

    const entrySource = [
        ...preloads.map((mod) => `import ${JSON.stringify(mod)};`),
        `import 'node:test';`,
        ...files.map((file) => `import ${JSON.stringify(file)};`),
    ].join('\n');

    const result = await esbuild.build({
        stdin: {
            contents: entrySource,
            resolveDir: dirname(files[0]),
            loader: 'js',
        },
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        target,
        sourcemap: 'inline',
        plugins: [
            {
                name: 'node-browser-shims',
                setup(build) {
                    build.onResolve({ filter: /^node:(test|events)$/ }, (args) => ({
                        path: args.path,
                        namespace: 'node-shim',
                    }));
                    build.onLoad({ filter: /.*/, namespace: 'node-shim' }, (args) => ({
                        contents: args.path === 'node:test' ? NODE_TEST_SHIM : NODE_EVENTS_SHIM,
                        loader: 'js',
                    }));
                },
            },
        ],
    });

    const bundle = result.outputFiles[0].text;
    const browser = await chromium.launch();

    try {
        const page = await browser.newPage();
        const pageErrors = [];

        page
            .on('pageerror', (err) => {
                pageErrors.push(err.stack || err.message);
                console.error(err);
            })
            .on('console', (msg) => {
                if (msg.type() === 'error') {
                    console.error(`[browser] ${msg.text()}`);
                }
            });

        await page.exposeFunction('__report', (event) => {
            const indent = '  '.repeat(event.depth);
            if (event.type === 'suite:start') {
                console.log(`${indent}▶ ${event.name}`);
            } else if (event.type === 'test:pass') {
                console.log(`${indent}✔ ${event.name} (${event.durationMs.toFixed(1)}ms)`);
            } else if (event.type === 'test:skip') {
                console.log(`${indent}- ${event.name} (skipped)`);
            } else if (event.type === 'test:fail') {
                console.log(`${indent}✖ ${event.name} (${event.durationMs.toFixed(1)}ms)`);
                console.log(`${indent}  ${event.message.replaceAll('\n', `\n${indent}  `)}`);
            }
        });

        await page.setContent('<!doctype html><html><body></body></html>');
        await page.addScriptTag({ content: bundle });
        const summary = await page.evaluate(() => globalThis.__runBrowserTests(5000));

        console.log(`\nℹ browser tests ${summary.tests}`);
        console.log(`ℹ suites ${summary.suites}`);
        console.log(`ℹ pass ${summary.pass}`);
        console.log(`ℹ fail ${summary.fail}`);
        console.log(`ℹ skipped ${summary.skipped}`);

        if (summary.fail > 0 || pageErrors.length > 0) {
            process.exitCode = 1;
        }
    } finally {
        await browser.close();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
