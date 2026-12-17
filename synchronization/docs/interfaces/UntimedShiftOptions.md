# Interface: UntimedShiftOptions\<T\>

Options for a cancellable, optionally filtered wait on [Queue.shiftOrWait](../classes/Queue.md#shiftorwait) or [FairQueue.shiftOrWait](../classes/FairQueue.md#shiftorwait)
with no timeout.

## Extends

- [`UntimedWaitOptions`](UntimedWaitOptions.md)
- [`ShiftOptions`](ShiftOptions.md)\<`T`\>

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The type of the queued items. |

## Properties

| Property | Type | Description | Overrides | Inherited from |
| ------ | ------ | ------ | ------ | ------ |
| <a id="property-accept"></a> `accept?` | (`data`) => `boolean` | Optional predicate; items for which it returns `false` are discarded without charging flow deficit. | - |  |
| <a id="property-fibersignal"></a> `fiberSignal?` | `boolean` | Whether to also observe the current [Fiber](../classes/Fiber.md)'s abort signal. Defaults to `true`. | - |  |
| <a id="property-signal"></a> `signal?` | `AbortSignal` | Give up when this signal is aborted, rejecting with the signal's reason. | - |  |
| <a id="property-timeout"></a> `timeout?` | `undefined` | Omit the timeout to wait indefinitely unless an accepted item arrives, cancelled, or closed. |  | - |
