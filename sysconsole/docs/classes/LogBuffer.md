# Class: LogBuffer

## Extends

- `Writable`

## Constructors

### Constructor

```ts
new LogBuffer(): LogBuffer;
```

## Methods

### \_write()

```ts
_write(
   chunk, 
   _encoding, 
   callback
): void;
```

#### Parameters

| Parameter | Type |
| ------ | ------ |
| `chunk` | `string` \| `Buffer`\<`ArrayBufferLike`\> |
| `_encoding` | `string` |
| `callback` | (`error`) => `void` |

***

### getAndClear()

```ts
getAndClear(): string;
```
