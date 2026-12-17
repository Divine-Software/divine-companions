# Interface: FiberOptions

Options accepted by the [Fiber](../classes/Fiber.md) constructor.

## Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-fibersignal"></a> `fiberSignal?` | `boolean` | Whether to inherit cancellation from the parent [Fiber](../classes/Fiber.md). Defaults to `true`. |
| <a id="property-name"></a> `name?` | `string` | Optional display name. Defaults to `Fiber #<id>`. |
| <a id="property-signal"></a> `signal?` | `AbortSignal` | External `AbortSignal` linked to this fiber's cancellation. |
