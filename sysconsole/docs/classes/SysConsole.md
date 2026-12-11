# Class: SysConsole

## Extends

- `Console`

## Implements

- `Console`
- [`SysConsoleFunctions`](../interfaces/SysConsoleFunctions.md)

## Constructors

### Constructor

> **new SysConsole**(`options?`, `inspectOptions?`): `SysConsole`

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `options?` | `Partial`\<[`SysConsoleOptions`](../interfaces/SysConsoleOptions.md)\> |
| `inspectOptions?` | `InspectOptions` |

## Properties

| Property | Type |
| ------ | ------ |
| <a id="property-options"></a> `options` | [`SysConsoleOptions`](../interfaces/SysConsoleOptions.md) |

## Methods

### alert()

> **alert**(...`args`): `void`

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### crit()

> **crit**(...`args`): `void`

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### emerg()

> **emerg**(...`args`): `void`

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### notice()

> **notice**(...`args`): `void`

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### set()

> **set**(`options?`): `this`

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `options?` | `Partial`\<[`SysConsoleOptions`](../interfaces/SysConsoleOptions.md)\> |

***

### syslogFunctions()

> **syslogFunctions**(`highestLevel?`): `Partial`\<[`SyslogFunctions`](../type-aliases/SyslogFunctions.md)\>

Returns an object containing all syslog functions up to and including the specified severity level.

The result of this function is useful for passing to a `Partial<Console>` logger, so that only the functions up
to and including the specified severity level are forwarded to this `SysConsole` instance..

Note that the `SysConsole`'s configured highestLevel option is still respected. The `highestLevel` parameter only
affects what functions to return.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `highestLevel?` | [`Severity`](../type-aliases/Severity.md) | The highest severity level to include. Default is the currently set `highestLevel` option. |

#### Returns

An object containing all syslog functions up to and including the specified severity level.

***

### replaceConsole()

> `static` **replaceConsole**(`options?`, `inspectOptions?`): `SysConsole`

Creates a new `SysConsole` instance and replaces the global console object with it.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | `Partial`\<[`SysConsoleOptions`](../interfaces/SysConsoleOptions.md)\> | `SysConsole` options. |
| `inspectOptions?` | `InspectOptions` | Node.js `InspectOptions`. |

#### Returns

The new `SysConsole` instance, which is also the new global console object.
