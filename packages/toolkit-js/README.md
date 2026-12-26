# @mainset/toolkit-js

Small JavaScript functions with TypeScript types, for the browser and Node, with no dependencies.

## Install

```bash
npm install @mainset/toolkit-js
```

## Quick start

```ts
import { clamp, debounce, escapeHtml, merge, set } from '@mainset/toolkit-js';

merge({ server: { port: 3000 } }, { server: { host: 'localhost' } });
// { server: { port: 3000, host: 'localhost' } }

clamp(120, 0, 100); // 100
```

| Function                                 | What it does                                          |
| ---------------------------------------- | ----------------------------------------------------- |
| [`clamp`](./docs/api.md#clamp)           | Keeps a number in a range                             |
| [`debounce`](./docs/api.md#debounce)     | Calls a function once, after the calls have stopped   |
| [`escapeHtml`](./docs/api.md#escapehtml) | Makes text safe to put into HTML                      |
| [`merge`](./docs/api.md#merge)           | Merges two objects, with everything nested in them    |
| [`set`](./docs/api.md#set)               | Sets a nested value by its path, e.g. `users[0].name` |

## Documentation

| Page                 | What is in it                                      |
| -------------------- | -------------------------------------------------- |
| [API](./docs/api.md) | Every function: parameters, result, and edge cases |

For an AI agent, all of it in one file: https://mainset.io/en/docs/toolkit-js/llms-full.txt

## Requirements

The package has ES modules only: `import` it. `require()` works in Node 22.12 and later.

## License

[CC BY-NC 4.0](./LICENSE): free to use and change with attribution, not for commercial purposes.
