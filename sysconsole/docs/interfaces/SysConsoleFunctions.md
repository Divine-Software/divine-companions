# Interface: SysConsoleFunctions

## Extends

- [`SyslogFunctions`](../type-aliases/SyslogFunctions.md)

## Properties

| Property | Type | Inherited from |
| ------ | ------ | ------ |
| <a id="property-alert"></a> `alert` | (`message?`, ...`_optionalParams`) => `void` |  |
| <a id="property-crit"></a> `crit` | (`message?`, ...`_optionalParams`) => `void` |  |
| <a id="property-debug"></a> `debug` | (`message?`, ...`_optionalParams`) => `void` |  |
| <a id="property-emerg"></a> `emerg` | (`message?`, ...`_optionalParams`) => `void` |  |
| <a id="property-error"></a> `error` | (`message?`, ...`_optionalParams`) => `void` |  |
| <a id="property-info"></a> `info` | (`message?`, ...`_optionalParams`) => `void` |  |
| <a id="property-notice"></a> `notice` | (`message?`, ...`_optionalParams`) => `void` |  |
| <a id="property-warn"></a> `warn` | (`message?`, ...`_optionalParams`) => `void` |  |

## Methods

### set()

> **set**(`options?`): `this`

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `options?` | `Partial`\<[`SysConsoleOptions`](SysConsoleOptions.md)\> |

***

### syslogFunctions()

> **syslogFunctions**(`highestLevel?`): `Partial`\<[`SyslogFunctions`](../type-aliases/SyslogFunctions.md)\>

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `highestLevel?` | [`Severity`](../type-aliases/Severity.md) |
