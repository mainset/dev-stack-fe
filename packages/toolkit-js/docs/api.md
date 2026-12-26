# API

Every function of the package, with its parameters, its result and its edge cases.

All of them are named exports of `@mainset/toolkit-js`. Only `set`, and `merge` when you ask it to, change what you pass.

## clamp

```ts
clamp(value: number, min: number, max: number): number
```

Returns `value`, or the nearest end of the range when it is outside.

```ts
clamp(5, 0, 10); // 5
clamp(-1, 0, 10); // 0
clamp(11, 0, 10); // 10
```

`NaN` stays `NaN`. When `min` is greater than `max`, the result is `max`.

## debounce

```ts
debounce(fn: (...args) => void, delay: number): DebouncedFn
```

Returns a function that waits: `fn` runs once, `delay` milliseconds after the last call, with the arguments of that call.

```ts
const search = debounce((text: string) => fetchResults(text), 300);

input.addEventListener('input', () => search(input.value));
```

| On the result        | What it does                                                          |
| -------------------- | --------------------------------------------------------------------- |
| `search(text)`       | Starts the wait again                                                 |
| `search.cancel()`    | Drops the call that waits                                             |
| `search.flush(text)` | Runs `fn` at once with these arguments, and drops the call that waits |

In a React component, create it once and cancel it when the component goes away:

```tsx
const search = useMemo(() => debounce(onSearch, 300), [onSearch]);

useEffect(() => () => search.cancel(), [search]);
```

## escapeHtml

```ts
escapeHtml(text: string): string
```

Replaces `&`, `<`, `>`, `"` and `'` with their character codes. The browser then shows the text as it is and never reads it as markup.

```ts
const title = '<script>alert(1)</script>';

`<h1>${escapeHtml(title)}</h1>`; // shows the text
`<input value="${escapeHtml(title)}">`; // the quotes are required
```

> [!IMPORTANT]
> It is for text between tags and for attributes in quotes. It does not make a value safe inside `<script>` or `<style>`, or as the address in `href` and `src`: `javascript:alert(1)` has nothing to escape.

## merge

```ts
merge<T extends object>(obj1: T, obj2: T, options?: { isSourceObjMutated: boolean }): T
```

Returns `obj1` with everything in `obj2`.

| Values                                          | Result                                 |
| ----------------------------------------------- | -------------------------------------- |
| Two plain objects                               | Merged the same way, at any depth      |
| Two arrays                                      | Joined: those of `obj1` come first     |
| Anything else                                   | The value of `obj2`, `undefined` too   |
| A `Date`, a `RegExp`, a `Map`, a class instance | The value of `obj2`, never taken apart |

```ts
merge(
  { plugins: ['a'], output: { minify: true, target: 'web' } },
  { plugins: ['b'], output: { minify: false } },
);
// { plugins: ['a', 'b'], output: { minify: false, target: 'web' } }
```

| Option               | Type      | Default | Meaning                                          |
| -------------------- | --------- | ------- | ------------------------------------------------ |
| `isSourceObjMutated` | `boolean` | `false` | Write into `obj1` instead of making a new object |

What `obj2` doesn't have is shared with `obj1`, not copied. A `__proto__` key, for example in parsed JSON, is ignored.

## set

```ts
set<T extends object, V>(obj: T, path: string | (string | number)[], value: V): T
```

Sets a nested value **in `obj` itself** and returns `obj`. Objects and arrays missing on the way are created.

```ts
set({}, 'users[0].name', 'Ada'); // { users: [{ name: 'Ada' }] }
set({}, ['site', 'a.b'], 1); // { site: { 'a.b': 1 } }
```

- A whole number in the path (`[0]` or `.0`) makes an array when nothing is there yet. An existing object stays an object.
- Use the list form when a key has a dot or a bracket in it.
- A path with `__proto__`, `constructor` or `prototype` changes nothing: a path from a form or a URL can't reach the prototype every object shares.
