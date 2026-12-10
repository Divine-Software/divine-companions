# Class: SysConsole

## Extends

- `Console`

## Implements

- `Console`
- [`SysConsoleFunctions`](../interfaces/SysConsoleFunctions.md)

## Constructors

### Constructor

```ts
new SysConsole(options?, inspectOptions?): SysConsole;
```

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

```ts
alert(...args): void;
```

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### crit()

```ts
crit(...args): void;
```

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### emerg()

```ts
emerg(...args): void;
```

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### notice()

```ts
notice(...args): void;
```

#### Parameters

| Parameter | Type |
| ------ | ------ |
| ...`args` | `any`[] |

***

### set()

```ts
set(options?): this;
```

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `options?` | `Partial`\<[`SysConsoleOptions`](../interfaces/SysConsoleOptions.md)\> |

***

### syslogFunctions()

```ts
syslogFunctions(highestLevel?): Partial<SyslogFunctions>;
```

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

`Partial`\<[`SyslogFunctions`](../type-aliases/SyslogFunctions.md)\>

An object containing all syslog functions up to and including the specified severity level.

***

### replaceConsole()

```ts
static replaceConsole(options?, inspectOptions?): SysConsole;
```

Creates a new `SysConsole` instance and replaces the global console object with it.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `options?` | `Partial`\<[`SysConsoleOptions`](../interfaces/SysConsoleOptions.md)\> | `SysConsole` options. |
| `inspectOptions?` | `InspectOptions` | Node.js `InspectOptions`. |

#### Returns

`SysConsole`

The new `SysConsole` instance, which is also the new global console object.
