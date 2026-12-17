# Class: Fiber\<A, R\>

A lightweight asynchronous execution context with fiber-local storage and cooperative cancellation.

A fiber runs its entry function once when [start](#start) is called, inheriting a snapshot of
recursive [FiberLocal](FiberLocal.md) values and cancellation from the fiber that started it (unless
`{ fiberSignal: false }` is passed). Blocking waits on this library's synchronization primitives automatically
observe the current fiber's cancellation unless opted out with `{ fiberSignal: false }`.

## Type Parameters

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-a"></a> `A` *extends* `unknown`[] | `unknown`[] | Argument tuple accepted by the entry function and [start](#start). |
| <a id="type-parameter-r"></a> `R` | `unknown` | Return type of the entry function. |

## Constructors

### Constructor

> **new Fiber**\<`A`, `R`\>(`mainFn`, `options?`): `Fiber`\<`A`, `R`\>

Creates a new pending fiber.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `mainFn` | [`FiberEntry`](../type-aliases/FiberEntry.md)\<`A`, `R`\> | The entry function executed when [start](#start) is called. |
| `options?` | [`FiberOptions`](../interfaces/FiberOptions.md) | Optional [FiberOptions](../interfaces/FiberOptions.md) (`name`, `signal`, `fiberSignal`). |

#### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `mainFn` is not a function. |

## Properties

| Property | Modifier | Type | Description |
| ------ | ------ | ------ | ------ |
| <a id="property-id"></a> `id` | `readonly` | `number` | Unique monotonic identifier assigned when the fiber was constructed. |
| <a id="property-name"></a> `name` | `readonly` | `string` | Human-readable name for diagnostics and Zone.js labels. |

## Accessors

### result

#### Get Signature

> **get** **result**(): [`FiberResult`](../type-aliases/FiberResult.md)\<`R`\> \| `undefined`

Promise settled with the entry function's outcome, or `undefined` before [start](#start).

***

### signal

#### Get Signature

> **get** **signal**(): `AbortSignal`

An `AbortSignal` that aborts when this fiber or any of its ancestors is aborted.

Created lazily on first access; intended for interop with external APIs such as `fetch()` or timers.

##### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If accessed while [status](#status) is `'pending'`. |

***

### status

#### Get Signature

> **get** **status**(): [`FiberStatus`](../type-aliases/FiberStatus.md)

Current lifecycle state of the fiber.

***

### current

#### Get Signature

> **get** `static` **current**(): `Fiber`\<`unknown`[], `unknown`\> \| `undefined`

The currently executing fiber, or `undefined` outside any fiber context.

## Methods

### \[asyncDispose\]()

> **\[asyncDispose\]**(): `Promise`\<`void`\>

Closes the fiber with the default close reason.

***

### abort()

> **abort**(`reason?`): `void`

Cooperatively aborts this fiber and all of its running descendants.

Subsequent calls after the first abort are ignored. Calling `abort()` before [start](#start)
prevents the entry function from running when started.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The abort reason. Defaults to an `AbortError` DOM exception. |

***

### close()

> **close**(`reason?`): `Promise`\<`void`\>

Aborts the fiber and waits for it to settle.

Rejections matching the fiber's abort status are swallowed; any other failure from the entry function or its
cleanup is rethrown. If the fiber was never started, it is marked aborted and this method resolves immediately.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `reason?` | `unknown` | The close/abort reason. Defaults to an `InvalidStateError` DOM exception. |

#### Throws

| Type | Description |
| ------ | ------ |
| `unknown` | Any non-abort error thrown by the fiber while settling. |

***

### start()

> **start**(...`args`): [`FiberResult`](../type-aliases/FiberResult.md)\<`R`\>

Starts the fiber with the given arguments. Can only be called once.

Snapshots recursive [FiberLocal](FiberLocal.md) values and links cancellation from the currently running fiber (unless
`{ fiberSignal: false }` was passed) and from any external `AbortSignal` passed to the constructor. The entry
function runs on a microtask so [result](#result) is already assigned when it begins. If this fiber,
its parent, or its external `signal` was already aborted, the entry function is not invoked and the returned
promise rejects with the abort reason.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| ...`args` | `A` | Arguments forwarded to the entry function. |

#### Returns

The fiber's [result](#result) promise.

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the fiber has already been started. |
| `Error` | If no async-context backend is available or Zone.js validation fails. |

***

### enable()

#### Call Signature

> `static` **enable**(`backend`, `runtime?`): `void`

Explicitly selects the async-context backend used by all fibers.

If not called, the first [start](#start) call automatically enables `'node'`
(`AsyncLocalStorage`) when available, falling back to `'zone'` (Zone.js). Once a backend has been enabled,
it cannot be changed.

Pass `runtime` to supply `node:async_hooks` (for example on Node.js versions before 20.16 where
`process.getBuiltinModule` is unavailable) or a `Zone` object explicitly.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `backend` | `"node"` | The backend to enable (`'node'` or `'zone'`). |
| `runtime?` | `AsyncHooksRuntime` | Optional backend runtime (`node:async_hooks` for `'node'`, `Zone` for `'zone'`). |

##### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `backend` is not `'node'` or `'zone'`. |
| `Error` | If a backend is already enabled or the requested backend is unavailable. |

#### Call Signature

> `static` **enable**(`backend`, `runtime?`): `void`

Explicitly selects the async-context backend used by all fibers.

If not called, the first [start](#start) call automatically enables `'node'`
(`AsyncLocalStorage`) when available, falling back to `'zone'` (Zone.js). Once a backend has been enabled,
it cannot be changed.

Pass `runtime` to supply `node:async_hooks` (for example on Node.js versions before 20.16 where
`process.getBuiltinModule` is unavailable) or a `Zone` object explicitly.

##### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `backend` | `"zone"` | The backend to enable (`'node'` or `'zone'`). |
| `runtime?` | `ZoneRuntime` | Optional backend runtime (`node:async_hooks` for `'node'`, `Zone` for `'zone'`). |

##### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If `backend` is not `'node'` or `'zone'`. |
| `Error` | If a backend is already enabled or the requested backend is unavailable. |
