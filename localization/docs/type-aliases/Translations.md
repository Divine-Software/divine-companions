# Type Alias: Translations\<Base\>

```ts
type Translations<Base> = object;
```

A dictionary of translations.

## Type Parameters

| Type Parameter | Description |
| ------ | ------ |
| <a id="type-parameter-base"></a> `Base` *extends* [`BaseTranslation`](../interfaces/BaseTranslation.md)\<`unknown`\> | The type of the base/canonical translation. |

## Index Signature

```ts
[lang: string]: DeepPartialOrNull<Base> | null | undefined
```
