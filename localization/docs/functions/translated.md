# Function: translated()

## Call Signature

```ts
function translated<T, Base>(
   base, 
   translations, 
   languages
): Base;
```

A function that builds a merged view of all translations. The merging is done on-demand using a Proxy wrapper.

### Type Parameters

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-t"></a> `T` | - | The allowed key types. Force this type parameter to ensure your translations are what you expect. |
| <a id="type-parameter-base"></a> `Base` *extends* [`BaseTranslation`](../interfaces/BaseTranslation.md)\<`T`\> | [`BaseTranslation`](../interfaces/BaseTranslation.md)\<`T`\> | - |

### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `base` | `Base` | The base translation, which defines what keys are available. |
| `translations` | [`Translations`](../type-aliases/Translations.md)\<`Base`\> | A dictionary of translations, where the keys are (usually) an RFC 5646 language code, just like `Navigator.language` in browsers. |
| `languages` | `string` \| `string`[] | Either an exact array of language codes to look up from `translations` (in *increasing* order of priority), or a single language tag, which will be transformed into a `[ language, language-COUNTRY ]` tuple. |

### Returns

`Base`

A Proxy-based merged view of the translations.

## Call Signature

```ts
function translated<T, Base>(base, ...translations): Base;
```

A function that builds a merged view of all translations. The merging is done on-demand using a Proxy wrapper.

### Type Parameters

| Type Parameter | Default type | Description |
| ------ | ------ | ------ |
| <a id="type-parameter-t-1"></a> `T` | - | The allowed key types. Force this type parameter to ensure your translations are what you expect. |
| <a id="type-parameter-base-1"></a> `Base` *extends* [`BaseTranslation`](../interfaces/BaseTranslation.md)\<`T`\> | [`BaseTranslation`](../interfaces/BaseTranslation.md)\<`T`\> | - |

### Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `base` | `Base` | The base translation, which defines what keys are available. |
| ...`translations` | ( \| [`DeepPartialOrNull`](../type-aliases/DeepPartialOrNull.md)\<`Base`\> \| `null` \| `undefined`)[] | Additional — possibly partial — translations, in *increasing* order of priority, ignoring `null`/`undefined` values. |

### Returns

`Base`

A Proxy-based merged view of the translations.
