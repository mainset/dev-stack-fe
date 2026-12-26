# Proxy

Forward some requests of the app to another server, such as an API, so the browser talks to one address only and needs no CORS.

```js
// config/proxy.config.mjs
const proxyConfigByPath = {
  '/api/': {
    pathFilter: '/api/',
    target: process.env.API_URL,
    changeOrigin: true,
  },
};

export default proxyConfigByPath;
```

With `API_URL=https://api.example.com`, a request for `/api/users?page=2` goes to `https://api.example.com/api/users?page=2`.

## Who reads the file

| Command                                        | The rules are used                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| `web-app --exec serve --serveMode csr`         | Always, from `config/proxy.config.mjs`. Restart it after a change        |
| `web-app --exec serve` and `serve-static`, SSR | When `config/ssr-server.config.mts` passes them as `proxyConfigByPath`   |
| `web-app --exec serve-static --serveMode csr`  | When `config/serve-static.config.mjs` passes them as `proxyConfigByPath` |

One file serves them all:

```ts
// config/ssr-server.config.mts
import { runtimePathById } from '@mainset/cli/runtime';
import type { SSRConfigParams } from '@mainset/cli/ssr-server';
import path from 'path';

import proxyConfigByPath from './proxy.config.mjs';

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [{ rootPath: path.join(runtimePathById.dist, 'public') }],
  proxyConfigByPath,
  renderSSRContentByPath: {
    async '/{*any}'() {
      return { html: '<!doctype html><h1>Home</h1>' };
    },
  },
};

export default ssrServerConfig;
```

```ts
// config/proxy.config.d.mts
import type { SSRConfigParams } from '@mainset/cli/ssr-server';

declare const proxyConfigByPath: SSRConfigParams['proxyConfigByPath'];

export default proxyConfigByPath;
```

```js
// config/serve-static.config.mjs
import proxyConfigByPath from './proxy.config.mjs';

export default { proxyConfigByPath };
```

The second file gives the first one its types.

## A rule

`proxyConfigByPath` is an object. The keys are names for the warnings: they choose nothing. `pathFilter` chooses the requests. The values are the [options of http-proxy-middleware](https://github.com/chimurai/http-proxy-middleware#options); these are the ones most projects need:

| Option         | Type                                 | Default       | Meaning                                                                                          |
| -------------- | ------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------ |
| `pathFilter`   | `string`, `string[]` or a function   | every request | The paths to forward: a beginning (`/api/`), a glob (`/api/**`), or `(pathname, req) => boolean` |
| `target`       | URL                                  | none          | Where to forward to. A rule without `target` and `router` is off                                 |
| `router`       | function or object                   | none          | Chooses the target for each request                                                              |
| `changeOrigin` | `boolean`                            | `false`       | Sends the target's host in the `Host` header. Most hosted APIs need it                           |
| `pathRewrite`  | `{ [regexp]: string }` or a function | none          | Changes the path                                                                                 |
| `ws`           | `boolean`                            | `false`       | Forwards WebSockets too                                                                          |
| `xfwd`         | `boolean`                            | `false`       | Adds the `X-Forwarded-*` headers, with the visitor's address                                     |
| `secure`       | `boolean`                            | `true`        | Refuses a target with an invalid certificate                                                     |

A request goes to the first rule that fits it, in the order you write them. Files of the build come before the rules, pages after them.

> [!IMPORTANT]
> Always set `pathFilter`. A rule without it takes every request that is not a file, your pages too.

## Recipes

### Drop a part of the path

Paths are forwarded whole. To send `/api/users` as `/users`:

```js
// config/proxy.config.mjs
export default {
  '/api/': {
    pathFilter: '/api/',
    target: process.env.API_URL,
    pathRewrite: { '^/api/': '/' },
    changeOrigin: true,
  },
};
```

### WebSockets

```js
// config/proxy.config.mjs
export default {
  '/live/': {
    pathFilter: '/live/',
    target: process.env.LIVE_URL,
    ws: true,
  },
};
```

In the browser, connect to the app's own address:

```js
const socket = new WebSocket(
  `${location.origin.replace('http', 'ws')}/live/chat`,
);
```

Only browsers since 2024 take a relative one, `new WebSocket('/live/chat')`.

A restart of the server closes its connections: let the client connect again. Don't use the exact path `/ws` in CSR mode: webpack-dev-server has it.

### A target that is not always there

A rule whose `target` is empty is off, and the server says so when it starts:

```
[mainset cli] The proxy rule "/api/" has no target, so it is off. Is an environment variable missing?
```

So the app still starts on a computer without that variable. Requests for the path then go on to the pages.

## Security

- **Everyone who can open the app can use its proxy.** The target sees your server's address, not the visitor's. A firewall or VPN that lets only your server in does not protect the target: it needs its own sign-in.
- **Everything is forwarded**: the method, the body and all headers, with `Cookie` and `Authorization`. Forward only to servers you trust with your visitors' sessions.
- **Keep `pathFilter` narrow**: `/api/public/`, not `/`. End it with a slash: `/api` also takes `/api-internal`.
- **A key added with `headers` works for every visitor.** Add one only for paths that are safe for all of them.
- **Never build a target from the request** in `router`. A visitor could then reach any address your server can.
- The dev servers listen on every address of your computer. Others on the same network can use the proxy too. In SSR mode, `listenHost: '127.0.0.1'` stops that.

## Common mistakes

| You see                                                       | Why                                                  | What to do                                            |
| ------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------- |
| `The proxy rule "…" has no target, so it is off`              | The variable in `target` is not set                  | Add it to `.env`, or to the server's environment      |
| 504, `Error occurred while trying to proxy: …`                | The target doesn't answer, or its address is wrong   | Check `target`, and that the server can reach it      |
| It works in development and answers with a page in production | The server's config doesn't pass `proxyConfigByPath` | Add it, see [Who reads the file](#who-reads-the-file) |
| The API answers 404 for every path                            | The path is forwarded whole                          | Add `pathRewrite`                                     |
| The API answers with another site, or a TLS error             | It got your app's `Host`                             | Add `changeOrigin: true`                              |
