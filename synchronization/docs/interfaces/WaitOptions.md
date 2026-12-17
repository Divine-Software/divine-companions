# Interface: WaitOptions

Options for a wait that can time out, be cancelled, or both.

## Extended by

- [`UntimedWaitOptions`](UntimedWaitOptions.md)
- [`ShiftOptions`](ShiftOptions.md)

## Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-fibersignal"></a> `fiberSignal?` | `boolean` | Whether to also observe the current [Fiber](../classes/Fiber.md)'s abort signal. Defaults to `true`. |
| <a id="property-signal"></a> `signal?` | `AbortSignal` | Give up when this signal is aborted, rejecting with the signal's reason. |
| <a id="property-timeout"></a> `timeout?` | `number` | Maximum wait in milliseconds. The waiting method documents its timeout result. |
