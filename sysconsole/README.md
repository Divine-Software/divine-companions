# The Divine Syslog Console

This is a pure JavaScript (or TypeScript, actually) `Console` replacement for *Node.js* that sends all the log messages
to a remote syslog server via either UDP or TCP.

It's more or less [rconsole](https://github.com/tblobaum/rconsole)-compatible.

## How to use

You can instantiate the `SysConsole` object manually, but what you probably want is this:

```typescript
import { SysConsole } from '@divine/sysconsole';

declare var console : SysConsole;

SysConsole.replaceConsole({ loghost: 'localhost', facility: 'local0', title: 'MySweetApp', showFile: false, syslogTags: true, highestLevel: 'info' });
```

Set `showFunc: true` to include the calling function or method name in the log header.
Names come from V8's call-site information; module-level code and anonymous functions
without an inferred name have no function name to display.

Failed `console.assert()` calls log at error severity; successful assertions produce no output.

## API documentation

The complete [API reference](https://github.com/Divine-Software/divine-companions/tree/master/sysconsole/docs)
is generated from the TSDoc comments in the source code.

## Tests

Run `make -C sysconsole test` from the repository root to build and run the automated tests.
