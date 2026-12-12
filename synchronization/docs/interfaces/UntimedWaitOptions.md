# Interface: UntimedWaitOptions

Options for a cancellable wait with no timeout.

## Extends

- [`WaitOptions`](WaitOptions.md)

## Extended by

- [`UntimedShiftOptions`](UntimedShiftOptions.md)

## Properties

| Property | Type | Description | Overrides | Inherited from |
| ------ | ------ | ------ | ------ | ------ |
| <a id="property-signal"></a> `signal?` | `AbortSignal` | Give up when this signal is aborted, rejecting with the signal's reason. | - |  |
| <a id="property-timeout"></a> `timeout?` | `undefined` | Omit the timeout to wait indefinitely unless notified, cancelled, or closed. |  | - |
