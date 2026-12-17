# @divine/sysconsole

## 2.2.0-beta.2

### Minor Changes

- a30f1c7: Added `format` option in `SysConsoleOptions` for customizing the log records.

## 2.1.2-beta.1

### Patch Changes

- 37ed72e: Published packages were broken.

## 2.1.2-beta.0

### Patch Changes

- dfa37aa: Failed console.assert() calls are now logged at error severity.
- dfa37aa: Dropped the `stack-trace` dependency.

## 2.1.1

### Patch Changes

- 245324a: Export SysConsole API as an interface (for global Console amendment).

## 2.1.0

### Minor Changes

- 79c0adb: Console is a namespace, not a class. Methods must be callable stand-alone.
- faca30b: Added syslogFunctions.

## 2.0.0

### Major Changes

- Now supports passing custom `InspectOptions`.
- Color support.
- Requires _NodeJS_ v10 because of this.

## 1.1.0

### Minor Changes

- Initial public release.
