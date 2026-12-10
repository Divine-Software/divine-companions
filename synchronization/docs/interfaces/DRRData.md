# Interface: DRRData\<T\>

A payload and its deficit round-robin scheduling metadata.

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-t"></a> `T` | The payload type. |

## Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-data"></a> `data` | `T` | The payload returned by readers. Cannot be `undefined`. |
| <a id="property-id"></a> `id` | `string` | The flow ID. Items in the same flow are consumed in arrival order. |
| <a id="property-size"></a> `size` | `number` | The positive finite cost of the item, in the same units as the scheduling quantum. |
