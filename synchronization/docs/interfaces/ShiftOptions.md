# Interface: ShiftOptions\<T\>

Options for [Queue.shiftOrWait](../classes/Queue.md#shiftorwait) and [FairQueue.shiftOrWait](../classes/FairQueue.md#shiftorwait) that can time out, be cancelled, or filter
items.

## Extends

- [`WaitOptions`](WaitOptions.md)

## Extended by

- [`UntimedShiftOptions`](UntimedShiftOptions.md)

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The type of the queued items. |

## Properties

| Property | Type | Description | Inherited from |
| ------ | ------ | ------ | ------ |
| <a id="property-accept"></a> `accept?` | (`data`) => `boolean` | Optional predicate; items for which it returns `false` are discarded without charging flow deficit. | - |
| <a id="property-signal"></a> `signal?` | `AbortSignal` \| `null` | Give up when this signal is aborted, rejecting with the signal's reason. Pass `null` to ignore the current fiber's abort signal. |  |
| <a id="property-timeout"></a> `timeout?` | `number` | Maximum wait in milliseconds. The waiting method documents its timeout result. |  |
