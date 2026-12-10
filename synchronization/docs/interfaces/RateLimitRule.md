# Interface: RateLimitRule

Configures one continuously refilled token bucket per key.

Both fields and their product must be positive safe integers.

## Properties

| Property | Type | Description |
| ------ | ------ | ------ |
| <a id="property-limit"></a> `limit` | `number` | Maximum burst in units, and the number of units replenished over one [period](#property-period). |
| <a id="property-period"></a> `period` | `number` | Refill period in milliseconds. |
