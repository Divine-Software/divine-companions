# Class: DRRQueue\<T, F\>

A non-blocking deficit round-robin queue.

Active flows receive a fixed quantum on each turn and use it to pay for items in arrival order. Unused credit
carries over while a flow remains active, so items larger than the quantum are still served.

## Example

```ts
import { DRRQueue } from '@divine/synchronization';

const queue = new DRRQueue<string>(2);
queue.push({ id: 'a', data: 'large', size: 3 });
queue.push({ id: 'b', data: 'small', size: 1 });
console.log(queue.shift(), queue.shift()); // small large
```

## See

M. Shreedhar and George Varghese,
     [Efficient Fair Queuing Using Deficit Round-Robin](http://www.ecs.umass.edu/ece/wolf/courses/ECE697J/papers/DRR.pdf).

## Type Parameters

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-t"></a> `T` | - | The type of the queued payloads. |
| <a id="type-parameter-f"></a> `F` | `string` | The type of the flow IDs. Defaults to `string`. |

## Constructors

### Constructor

> **new DRRQueue**\<`T`, `F`\>(`quantumSize?`): `DRRQueue`\<`T`, `F`\>

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `quantumSize?` | `number` | Credit added to a flow's deficit on each turn. Defaults to `1`. |

#### Throws

| Type | Description |
| ------ | ------ |
| `RangeError` | If the quantum is not a positive finite number. |

## Accessors

### length

#### Get Signature

> **get** **length**(): `number`

The total number of buffered items across all flows.

## Methods

### push()

> **push**(`_data`): `number`

Adds an item to the tail of its flow.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `_data` | [`DRRData`](../interfaces/DRRData.md)\<`T`, `F`\> | The payload and its scheduling metadata. |

#### Returns

The new total number of buffered items.

#### Throws

| Type | Description |
| ------ | ------ |
| `TypeError` | If the payload is `undefined`. |
| `RangeError` | If the item size is not a positive finite number. |

***

### retain()

> **retain**(`keep`): `number`

Keeps only the queued items for which `keep` returns `true`, preserving their order within each flow. Flows
left empty are removed and rejoin the round when they get new items. If `keep` throws, the queue is unchanged.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `keep` | (`data`) => `boolean` | Returns `true` to keep an item and `false` to remove it. |

#### Returns

The number of removed items.

***

### shift()

> **shift**(`accept?`): `T` \| `undefined`

Removes the next scheduled item and returns its payload, or `undefined` if the queue is empty.

#### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `accept?` | (`data`) => `boolean` | Optional predicate; items for which it returns `false` are discarded without charging the flow's deficit. |

#### Returns

The next accepted item's payload, or `undefined` if no accepted item remains.
