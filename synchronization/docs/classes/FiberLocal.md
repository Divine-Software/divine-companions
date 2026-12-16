# Class: FiberLocal\<T\>

Per-fiber storage slot accessed through [get](#get), [tryGet](#tryget),
and [set](#set).

When [recursive](#property-recursive) is `true`, values set in a parent fiber are shallow-copied into
child fibers at [start](Fiber.md#start); subsequent updates in either fiber do not affect the other.

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The value type stored in each fiber. |

## Constructors

### Constructor

> **new FiberLocal**\<`T`\>(`_initializer`, `name?`, `recursive?`): `FiberLocal`\<`T`\>

Creates a new fiber-local storage key.

#### Parameters

| Parameter | Type | Default value | Description |
| ------ | ------ | ------ | ------ |
| `_initializer` | () => `T` | `undefined` | Called once per fiber on the first [get](#get) (or [tryGet](#tryget)) when no value has been set or inherited. |
| `name?` | `string` | `undefined` | Optional human-readable name, also used as the internal symbol description. |
| `recursive?` | `boolean` | `false` | When `true`, child fibers inherit a snapshot of the starter fiber's value at `start()`. |

#### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `_initializer` is not a function. |

## Properties

| Property | Modifier | Type | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-name"></a> `name` | `readonly` | `string` \| `undefined` | Optional human-readable name for this fiber-local key. |
| <a id="property-recursive"></a> `recursive` | `readonly` | `boolean` | Whether child fibers inherit a snapshot of the starter fiber's value at [start](Fiber.md#start). |

## Methods

### get()

> **get**(): `T`

Returns this fiber's value, invoking the initializer and storing its result on first access.

#### Returns

The current fiber's value.

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If called outside an active fiber context. |

***

### set()

> **set**(`val`): `T`

Replaces this fiber's value without affecting parent or already-started child fibers.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `val` | `T` | The value to store for the current fiber. |

#### Returns

The stored value.

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If called outside an active fiber context. |

***

### tryGet()

> **tryGet**(): `T` \| `undefined`

Returns this fiber's value (initializing it if needed), or `undefined` if called outside an active fiber.

#### Returns

The current fiber's value, or `undefined` outside a running fiber.
