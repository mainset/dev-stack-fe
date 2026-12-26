# Server rendering

Render the pages of an app on the server, and decide the status, headers, cookies and redirects of each answer.

```ts
// config/ssr-server.config.mts
import { runtimePathById } from '@mainset/cli/runtime';
import {
  type SSRConfigParams,
  readHtmlTemplate,
  renderHtmlTemplate,
} from '@mainset/cli/ssr-server';
import path from 'path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { App } from '../src/app';

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [{ rootPath: path.join(runtimePathById.dist, 'public') }],
  renderSSRContentByPath: {
    async '/{*any}'({ reqUrl }) {
      const html = renderToString(createElement(App, { url: reqUrl }));

      return {
        html: renderHtmlTemplate(await readHtmlTemplate(), {
          rootId: 'root',
          html,
        }),
      };
    },
  },
};

export default ssrServerConfig;
```

```tsx
// src/app.tsx
export const App = ({ url }: { url: string }) => <h1>You are at {url}</h1>;
```

```ts
// src/index.ts
import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';

import { App } from './app';

const { pathname, search } = window.location;

hydrateRoot(
  document.getElementById('root')!,
  createElement(App, { url: pathname + search }),
);
```

```html
<!-- src/index.template.html -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
```

Run it with `NODE_ENV=development ms-cli web-app --exec serve`. The config is a part of the app: webpack compiles it with the code it imports, so it can use TypeScript, styles and images. Any library that renders to a string works, not only React.

## The config

The file's default export, of type `SSRConfigParams`:

| Field                    | Type                                                       | Default              | Meaning                                       |
| ------------------------ | ---------------------------------------------------------- | -------------------- | --------------------------------------------- |
| `renderSSRContentByPath` | `Record<string, render function>`                          | required             | A render function for each path               |
| `serveStatics`           | [`ServeStaticConfig[]`](./production.md#the-static-server) | `dist/public` at `/` | The folders whose files are served            |
| `proxyConfigByPath`      | `Record<string, rule>`                                     | none                 | [Requests forwarded to an API](./proxy.md)    |
| `listenPort`             | `number`                                                   | `PORT`, or 3000      | The port                                      |
| `listenHost`             | `string`                                                   | every address        | Listen on this address only, e.g. `127.0.0.1` |

> [!WARNING]
> Never serve `dist` itself: `dist/private` holds your server's code, and anyone could download it.

A request is answered by the first of these that has something for it: a file of `serveStatics`, a proxy rule, a render function. Render functions get `GET` and `HEAD` requests only. Anything else is a 404.

### Paths

The keys are [Express 5 paths](https://expressjs.com/en/guide/routing.html), tried in the order you write them. The first match wins, so the one for everything goes last.

| Path            | Matches                                                      |
| --------------- | ------------------------------------------------------------ |
| `/robots.txt`   | that URL                                                     |
| `/products/:id` | `/products/42`. The function finds the id in `reqUrl` itself |
| `/docs/{*any}`  | `/docs/` and everything under it                             |
| `/{*any}`       | every URL, `/` included                                      |

## What a render function gets

`SSRRenderParams`:

| Field        | Type                  | Example                           | Meaning                                                                                       |
| ------------ | --------------------- | --------------------------------- | --------------------------------------------------------------------------------------------- |
| `reqUrl`     | `string`              | `/cart?step=2`                    | The path with the query                                                                       |
| `fullUrl`    | `string`              | `https://example.com/cart?step=2` | The whole URL, from the request's `Host` header                                               |
| `reqHeaders` | `IncomingHttpHeaders` | `reqHeaders['accept-language']`   | The request's headers, their names in lower case. Cookies are in `reqHeaders.cookie`, as text |

## What it returns

A promise of `SSRRenderResult`:

| Field     | Type                                 | Default  | Meaning                                               |
| --------- | ------------------------------------ | -------- | ----------------------------------------------------- |
| `html`    | `string`                             | required | The body. HTML, unless you set another `Content-Type` |
| `status`  | `number`                             | `200`    | The status code                                       |
| `headers` | `Record<string, string \| string[]>` | none     | Response headers                                      |
| `cookies` | `SSRRenderCookie[]`                  | none     | Cookies to set                                        |

`SSRRenderCookie`:

| Field     | Type            | Default         | Meaning                                                                                                                       |
| --------- | --------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `name`    | `string`        | required        | The cookie's name                                                                                                             |
| `value`   | `string`        | required        | Its value. It is URL-encoded for you                                                                                          |
| `options` | `CookieOptions` | `{ path: '/' }` | [Express's options](https://expressjs.com/en/api.html#res.cookie): `httpOnly`, `secure`, `sameSite`, `maxAge` in milliseconds |

## What it may throw

| Thrown                                                        | The visitor gets                                                                    |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| A `Response` with a status 300 to 399 and a `Location` header | The redirect, with the other headers and cookies of the `Response`                  |
| Any other `Response`                                          | Its status, headers, cookies and body. Without a body: its `statusText`, or `Error` |
| Anything else                                                 | Status 500 and `Internal Server Error`. The error goes to the server's log          |

`Response` is the one built into Node. Routers and loaders that throw a `Response` for a redirect or a 404 work with no extra code.

## The HTML template

The build writes the page to `dist/public/server.html`: `src/index.template.html` with the scripts and styles added. Two functions fill it in:

| Function                                | Returns           | Meaning                                                                                                |
| --------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------ |
| `readHtmlTemplate(filePath?)`           | `Promise<string>` | Reads the template. Default path: `dist/public/server.html`                                            |
| `renderHtmlTemplate(template, content)` | `string`          | The page: the template with the app in its root element. It throws if the root is missing or not empty |

`content` is an `HtmlTemplateContent`:

| Field      | Type       | Default  | Meaning                                                                        |
| ---------- | ---------- | -------- | ------------------------------------------------------------------------------ |
| `rootId`   | `string`   | required | The `id` of the element the app renders into. It must be empty in the template |
| `html`     | `string`   | required | What the app rendered                                                          |
| `headTags` | `string[]` | `[]`     | Tags for the end of `<head>`                                                   |

> [!WARNING]
> `html` and `headTags` go into the page as they are. React escapes what it renders. In everything else, escape each value a user could have written, for example with `escapeHtml` of [`@mainset/toolkit-js`](../../toolkit-js/README.md).

## Recipes

### A title for each page

Leave `<title>` out of the template, or the page has two. Then add it to the rest of `<head>`:

```ts
// config/ssr-server.config.mts
import { runtimePathById } from '@mainset/cli/runtime';
import {
  type SSRConfigParams,
  readHtmlTemplate,
  renderHtmlTemplate,
} from '@mainset/cli/ssr-server';
import { escapeHtml } from '@mainset/toolkit-js';
import path from 'path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { App, getTitle } from '../src/app';

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [{ rootPath: path.join(runtimePathById.dist, 'public') }],
  renderSSRContentByPath: {
    async '/{*any}'({ reqUrl }) {
      return {
        html: renderHtmlTemplate(await readHtmlTemplate(), {
          rootId: 'root',
          html: renderToString(createElement(App, { url: reqUrl })),
          headTags: [
            `<title>${escapeHtml(getTitle(reqUrl))}</title>`,
            '<meta name="robots" content="index" />',
          ],
        }),
      };
    },
  },
};

export default ssrServerConfig;
```

`escapeHtml` needs `npm install @mainset/toolkit-js`.

### robots.txt and a sitemap

```ts
// config/ssr-server.config.mts
import { runtimePathById } from '@mainset/cli/runtime';
import type { SSRConfigParams } from '@mainset/cli/ssr-server';
import path from 'path';

const ORIGIN = 'https://example.com';
const PAGES = ['/', '/about'];

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [{ rootPath: path.join(runtimePathById.dist, 'public') }],
  renderSSRContentByPath: {
    async '/robots.txt'() {
      return {
        html: `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      };
    },
    async '/sitemap.xml'() {
      const urls = PAGES.map(
        (page) => `<url><loc>${ORIGIN}${page}</loc></url>`,
      );

      return {
        html: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      };
    },
    // Last: it matches every URL
    async '/{*any}'() {
      return { html: '<!doctype html><h1>Home</h1>' };
    },
  },
};

export default ssrServerConfig;
```

A `robots.txt` that never changes can be a file in `public/` instead. A file wins over a render function.

### Redirect, 404, cookies and caching

```ts
// config/ssr-server.config.mts
import { runtimePathById } from '@mainset/cli/runtime';
import type { SSRConfigParams } from '@mainset/cli/ssr-server';
import path from 'path';

const PAGE_BY_PATHNAME: Record<string, string> = { '/': 'Home' };

const ssrServerConfig: SSRConfigParams = {
  serveStatics: [{ rootPath: path.join(runtimePathById.dist, 'public') }],
  renderSSRContentByPath: {
    async '/{*any}'({ fullUrl, reqHeaders }) {
      const { pathname } = new URL(fullUrl);

      if (pathname === '/old-page') {
        throw new Response(null, { status: 301, headers: { Location: '/' } });
      }

      const page = PAGE_BY_PATHNAME[pathname];
      const isGerman = reqHeaders['accept-language']?.startsWith('de');
      const lang = isGerman ? 'de' : 'en';

      return {
        html: `<!doctype html><html lang="${lang}"><h1>${page ?? 'Not found'}</h1></html>`,
        status: page ? 200 : 404,
        headers: { 'Cache-Control': 'private, no-cache' },
        cookies: [
          {
            name: 'lang',
            value: lang,
            options: { sameSite: 'lax', path: '/' },
          },
        ],
      };
    },
  },
};

export default ssrServerConfig;
```

A page that depends on a cookie or on `Accept-Language` must not be stored by a shared cache: keep `private`, or add a `Vary` header.

### Behind a reverse proxy

A reverse proxy usually ends HTTPS and talks plain HTTP to this server. The server trusts `X-Forwarded-Proto` when the connection comes from the same machine or a private network (Express's `trust proxy` is `loopback, linklocal, uniquelocal`), so `fullUrl` starts with `https`. A proxy with a public address is not trusted.

`fullUrl` takes the host from the `Host` header, which the visitor controls. For canonical links, sitemaps and mails use a fixed address, as `ORIGIN` above. See [Reverse proxy](./production.md#reverse-proxy) for the headers to forward.

## The dev server

`ms-cli web-app --exec serve` runs the same server code as production, with these differences:

| In development                                                                                          | In production                                                         |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Every build is served by a new process. Nothing in memory survives a change                             | One process, until it is restarted                                    |
| The browser reloads when a newer build is served                                                        | No script is added to the page                                        |
| `GET` and `HEAD` requests wait for a build in progress, 30 seconds at most                              | Nothing waits                                                         |
| When a build fails, the last good one stays, and the error is in the terminal and the browser's console | The build stops                                                       |
| An error in a render function shows its stack trace                                                     | `Internal Server Error`                                               |
| A server that crashes in its first 10 seconds starts again with the next build, a later crash at once   | The command exits: [restart it](./production.md#crashes-and-restarts) |

The replaced process has 10 seconds to finish the requests and WebSockets it still has. URLs that start with `/__mainset__/dev/` belong to the dev server.

## Common mistakes

| You see                                                     | Why                                                                                  | What to do                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| `The HTML template has no empty element with the id "…"`    | `rootId` is not the `id` in the template, or that element has content, a comment too | Use the same `id`, and leave the element empty   |
| A page's script answers with HTML, and nothing is clickable | No entry of `serveStatics` has the file, so it goes to `/{*any}`                     | Add an entry with `rootPath` `dist/public`       |
| `/robots.txt` shows the app                                 | Its key is after `/{*any}`                                                           | Move it before                                   |
| `has no default export with {renderSSRContentByPath}`       | The config exports something else                                                    | Add `export default`                             |
| Canonical links start with `http://`                        | The reverse proxy doesn't send `X-Forwarded-Proto`, or has a public address          | Forward the header, or use a fixed address       |
| `window is not defined`                                     | Code for the browser ran on the server                                               | Move it into an effect, or check `typeof window` |
