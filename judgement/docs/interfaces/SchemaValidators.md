# Interface: SchemaValidators\<TypeMap\>

## Type Parameters

| Type Parameter |
| ------ |
| <a id="type-parameter-typemap"></a> `TypeMap` *extends* `object` |

## Methods

### as()

```ts
as<K>(
   type, 
   data, 
   source?
): TypeMap[K];
```

#### Type Parameters

| Type Parameter |
| ------ |
| <a id="type-parameter-k"></a> `K` *extends* `string` \| `number` \| `symbol` |

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `type` | `K` |
| `data` | `TypeMap`\[`K`\] |
| `source?` | `string` |

***

### is()

```ts
is<K>(type, data): data is TypeMap[K];
```

#### Type Parameters

| Type Parameter |
| ------ |
| <a id="type-parameter-k-1"></a> `K` *extends* `string` \| `number` \| `symbol` |

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `type` | `K` |
| `data` | `unknown` |
