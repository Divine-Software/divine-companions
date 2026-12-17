import { expect } from '@std/expect';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { describe, it, TestContext } from 'node:test';
import { runInNewContext } from 'node:vm';
import { SysConsole, SysConsoleOptions } from '../src/sysconsole';

function capture(t: TestContext, options?: Partial<SysConsoleOptions>) {
    function captureStream(stream: NodeJS.WriteStream): string[] {
        const messages: string[] = [];
        const write = stream.write;
        t.mock.method(stream, 'write', (...args: Parameters<typeof stream.write>) => {
            if (typeof args[0] !== 'string') {
                return write.apply(stream, args);
            }
            messages.push(args[0]);
            return true;
        });
        return messages;
    }
    const stdout = captureStream(process.stdout);
    const stderr = captureStream(process.stderr);

    const logger = new SysConsole({
        syslog: false,
        showTime: false,
        showTags: false,
        showFile: false,
        showLine: false,
        ...options,
    }, { colors: false });

    return { logger, stdout, stderr };
}

describe('SysConsole', () => {
    it('formats arguments and routes output to stderr or stdout, preferring stdout', (t) => {
        const { logger, stdout, stderr } = capture(t);
        logger.info('hello %s: %d', 'world', 42);
        logger.set({ stdout: true });
        logger.error('problem', { code: 7 });
        logger.set({ stdout: false, stderr: false });
        logger.warn('muted');

        expect(stderr).toEqual(['hello world: 42\n']);
        expect(stdout).toEqual(['problem { code: 7 }\n']);
    });

    it('filters syslog severities and maps log to info and dir to debug', (t) => {
        const { logger, stderr } = capture(t, { highestLevel: 'notice', showTags: true });
        logger.emerg('0');
        logger.alert('1');
        logger.crit('2');
        logger.error('3');
        logger.warn('4');
        logger.notice('5');
        logger.info('6');
        logger.log('6');
        logger.debug('7');
        logger.dir({ hidden: true });

        expect(stderr).toEqual([
            ' [EMERG] 0\n',
            ' [ALERT] 1\n',
            '  [CRIT] 2\n',
            ' [ERROR] 3\n',
            '  [WARN] 4\n',
            '[NOTICE] 5\n',
        ]);

        logger.set({ highestLevel: 'debug' });
        logger.log('visible');
        logger.dir({ visible: true });
        expect(stderr.slice(-2)).toEqual([
            '  [INFO] visible\n',
            ' [DEBUG] { visible: true }\n',
        ]);
    });

    it('logs failed assertions once at error severity and leaves successful assertions silent', (t) => {
        const { logger, stderr } = capture(t, { highestLevel: 'warn', showTags: true });
        logger.assert(true, 'not logged');
        logger.assert(false, 'broken %s', 'invariant');
        expect(stderr).toEqual([' [ERROR] Assertion failed: broken invariant\n']);

        logger.set({ highestLevel: 'crit' });
        logger.assert(false, 'filtered');
        expect(stderr).toHaveLength(1);
        logger.set({ highestLevel: 'debug' });
        logger.assert(false, 'still an error');
        expect(stderr[1]).toBe(' [ERROR] Assertion failed: still an error\n');
    });

    it('counts calls even when their debug output is filtered', (t) => {
        const { logger, stderr } = capture(t, { highestLevel: 'warn', showTags: true });
        logger.count('requests');
        expect(stderr).toEqual([]);
        logger.set({ highestLevel: 'debug' });
        logger.count('requests');
        expect(stderr).toEqual([' [DEBUG] requests: 2\n']);
    });

    it('returns bound severity functions that still respect the current filter', (t) => {
        const { logger, stderr } = capture(t, { highestLevel: 'warn' });
        const functions = logger.syslogFunctions('info');
        expect(Object.keys(logger.syslogFunctions())).toEqual(['emerg', 'alert', 'crit', 'error', 'warn']);
        expect(Object.keys(functions)).toEqual(['emerg', 'alert', 'crit', 'error', 'warn', 'notice', 'info']);
        const { warn, info } = functions;
        warn!('warning');
        info!('filtered');
        logger.set({ highestLevel: 'info' });
        info!('visible');
        expect(stderr).toEqual(['warning\n', 'visible\n']);
    });

    it('includes the named caller for inherited and syslog-specific methods', (t) => {
        const { logger, stderr } = capture(t, { showFunc: true });
        function namedCaller() {
            logger.info('info');
            logger.notice('notice');
            const { error } = logger;
            error('detached');
        }
        namedCaller();

        expect(stderr).toEqual([
            '[namedCaller] info\n',
            '[namedCaller] notice\n',
            '[namedCaller] detached\n',
        ]);
        logger.set({ showFunc: false });
        namedCaller();
        expect(stderr.slice(-3)).toEqual(['info\n', 'notice\n', 'detached\n']);
    });

    it('includes the class method and caller file and line, not sysconsole internals', (t) => {
        const { logger, stderr } = capture(t, { showFile: true, showLine: true, showFunc: true });
        class Example {
            log() {
                logger.info('info');
                logger.emerg('emergency');
            }
        }
        new Example().log();
        expect(stderr).toHaveLength(2);
        expect(stderr[0]).toMatch(/^\[[^\n]*sysconsole\.test\.(?:js|ts):\d+:Example\.log\] info\n$/);
        expect(stderr[1]).toMatch(/^\[[^\n]*sysconsole\.test\.(?:js|ts):\d+:Example\.log\] emergency\n$/);
    });

    it('does not invent a function name for module-level calls', (t) => {
        const { logger, stderr } = capture(t, { showFunc: true });
        runInNewContext('logger.info("top level")', { logger });
        expect(stderr).toEqual(['top level\n']);
    });

    it('captures the caller with a zero stack limit and restores custom stack hooks', (t) => {
        const { logger, stderr } = capture(t, { showFunc: true });
        const { prepareStackTrace, stackTraceLimit } = Error;
        const customPrepareStackTrace = () => 'custom stack';
        try {
            Error.prepareStackTrace = customPrepareStackTrace;
            Error.stackTraceLimit = 0;
            function namedCaller() {
                logger.info('message');
            }
            namedCaller();
            expect(Error.prepareStackTrace).toBe(customPrepareStackTrace);
            expect(Error.stackTraceLimit).toBe(0);
            expect(stderr).toEqual(['[namedCaller] message\n']);
        } finally {
            Error.prepareStackTrace = prepareStackTrace;
            Error.stackTraceLimit = stackTraceLimit;
        }
    });

    it('formats local timestamps according to date and millisecond options', (t) => {
        const { logger, stderr } = capture(t, { showTime: true });
        logger.info('time');
        logger.set({ showDate: true, showMillis: false });
        logger.info('date');
        logger.set({ showTime: false });
        logger.info('plain');
        expect(stderr[0]).toMatch(/^\d{2}:\d{2}:\d{2}\.\d{3} time\n$/);
        expect(stderr[1]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} date\n$/);
        expect(stderr[2]).toBe('plain\n');
    });

    it('rejects invalid facility and severity options', () => {
        expect(() => new SysConsole({ syslog: false, facility: 'invalid' as SysConsoleOptions['facility'] }))
            .toThrow("Invalid facility value 'invalid'");
        expect(() => new SysConsole({ syslog: false, highestLevel: 'invalid' as SysConsoleOptions['highestLevel'] }))
            .toThrow("Invalid highestLevel value 'invalid'");
    });

    it('replaces the global console and exposes syslog severity functions', (t) => {
        const original = global.console;
        t.after(() => { global.console = original; });
        const { logger, stderr } = capture(t);
        const replacement = SysConsole.replaceConsole(logger.options, { colors: false });
        expect(global.console).toBe(replacement);
        replacement.notice('replacement %d', 42);
        expect(stderr).toEqual(['replacement 42\n']);
    });

    it('sends RFC 5424 UDP messages with metadata and strips ANSI only from syslog', async (t) => {
        const server = createSocket('udp4');
        t.after(() => { server.close(); });
        server.bind(0, '127.0.0.1');
        await once(server, 'listening');
        const address = server.address();
        const { logger, stderr } = capture(t, {
            hostname: 'test-host',
            title: 'test-app',
            facility: 'local0',
            syslogTags: true,
            syslogMsgId: 'test-id',
            loghost: `127.0.0.1:${address.port}`,
        });
        t.after(() => { logger.set({ syslog: false }); });
        logger.set({ syslog: true });
        const received = once(server, 'message');
        logger.warn('\u001b[31mred\u001b[0m');
        const [packet] = await received;

        expect(packet.toString()).toMatch(/^<132>1 \S+ test-host test-app \d+ test-id - \[WARN\] red\n$/);
        expect(stderr).toEqual(['\u001b[31mred\u001b[0m\n']);
    });

    it('supports format callback to modify, replace, or suppress log records', (t) => {
        const { logger, stderr } = capture(t, {
            showTags: true,
            format: (record) => {
                if (record.message.includes('drop')) {
                    return null;
                } else if (record.level === 'warn') {
                    return { ...record, consoleHeader: '', message: JSON.stringify({ level: record.level, msg: record.message.trim() }) + '\n' };
                } else {
                    record.consoleHeader += '[req-42] ';
                    return undefined;
                }
            },
        });

        logger.info('hello');
        logger.info('drop me');
        logger.warn('careful');

        expect(stderr).toEqual([
            '  [INFO] [req-42] hello\n',
            '{"level":"warn","msg":"careful"}\n',
        ]);
    });
});
