# Interface: WaitOptions

Options for a wait that can time out, be cancelled, or both.

## Extended by

- [`UntimedWaitOptions`](UntimedWaitOptions.md)
- [`ShiftOptions`](ShiftOptions.md)

## Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-signal"></a> `signal?` | `AbortSignal` \| `null` | Give up when this signal is aborted, rejecting with the signal's reason. Pass `null` to ignore the current fiber's abort signal. |
| <a id="property-timeout"></a> `timeout?` | `number` | Maximum wait in milliseconds. The waiting method documents its timeout result. |
