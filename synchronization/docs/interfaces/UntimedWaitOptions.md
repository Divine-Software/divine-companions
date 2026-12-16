# Interface: UntimedWaitOptions

Options for a cancellable wait with no timeout.

## Extends

- [`WaitOptions`](WaitOptions.md)

## Extended by

- [`UntimedShiftOptions`](UntimedShiftOptions.md)

## Properties

| Property | Type | Description | Overrides | Inherited from |
| ------ | ------ | ------ | ------ | ------ |
| <a id="property-signal"></a> `signal?` | `AbortSignal` \| `null` | Give up when this signal is aborted, rejecting with the signal's reason. Pass `null` to ignore the current fiber's abort signal. | - |  |
| <a id="property-timeout"></a> `timeout?` | `undefined` | Omit the timeout to wait indefinitely unless notified, cancelled, or closed. |  | - |
