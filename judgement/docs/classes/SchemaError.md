# Class: SchemaError

## Extends

- `TypeError`

## Constructors

### Constructor

```ts
new SchemaError(
   errors?, 
   data, 
   source?
): SchemaError;
```

#### Parameters

| Parameter | Type | Default value |
| ------ | ------ | ------ |
| `errors?` | `ErrorObject`\<`string`, `Record`\<`string`, `any`\>, `unknown`\>[] | `[]` |
| `data` | `unknown` | `undefined` |
| `source?` | `string` | `''` |

## Properties

| Property | Modifier | Type | Default value |
| ------ | ------ | ------ | ------ |
| <a id="property-data"></a> `data` | `public` | `unknown` | `undefined` |
| <a id="property-errors"></a> `errors` | `public` | `ErrorObject`\<`string`, `Record`\<`string`, `any`\>, `unknown`\>[] | `[]` |

## Methods

### toString()

```ts
toString(): string;
```

Returns a string representation of an object.
