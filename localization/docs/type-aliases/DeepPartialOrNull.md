# Type Alias: DeepPartialOrNull\<T\>

> **DeepPartialOrNull**\<`T`\> = `T` *extends* `Function` ? `T` : `T` *extends* `object` ? \{ \[P in keyof T\]?: DeepPartialOrNull\<T\[P\]\> \| null \} : `T`

## Type Parameters

| Type Parameter |
| ------ |
| <a id="type-parameter-t"></a> `T` |
