# Production

Build an app, deploy it and keep its server running, with Docker or on a static host.

```bash
ms-cli web-app --exec build
PORT=8080 ms-cli web-app --exec serve-static
```

Both default to `NODE_ENV=production` and to server rendering. For a client-rendered app, add `--serveMode csr` to both.

> [!IMPORTANT]
> `serve-static` is a part of `@mainset/cli`. Move the package from `devDependencies` to `dependencies`, or a production install leaves it out. The bundler and the test tools are not needed.

## What to deploy

| App                             | Files                                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Server-rendered                 | `dist`, `package.json`, `node_modules` with `@mainset/cli`                                                |
| Client-rendered, `serve-static` | The same, with `config/serve-static.config.*` and the files it imports, such as `config/proxy.config.mjs` |
| Client-rendered, static host    | What is inside `dist`                                                                                     |

Start the command in the folder that has `package.json` and `dist`. The code your server uses is bundled into `dist/private`.

`dist/private` is your server's code: never put it on a static host or a CDN. Only `dist/public` is for the browser.

## Docker

For one app that uses npm:

```dockerfile
# Dockerfile
FROM node:26.15.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:26.15.1-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional
COPY --from=build /app/dist ./dist
# A client-rendered app also needs its server's config:
# COPY --from=build /app/config ./config
USER node
EXPOSE 3000
CMD ["node_modules/.bin/ms-cli", "web-app", "--exec", "serve-static"]
```

```
# .dockerignore
.git
.env*
node_modules
dist
```

```bash
docker build -t my-app .
docker run --restart unless-stopped -p 3000:3000 -e API_URL=https://api.example.com my-app
```

`--omit=optional` leaves out Vitest, Playwright and what they need. With pnpm the same is `--prod --no-optional`.

`ms-cli init --mode config` writes a `Dockerfile` and a `compose.yaml` for a pnpm monorepo with its apps in `apps/`. Before you use them:

- change the app's folder in their paths to yours
- add the scripts they run to the root `package.json`: `build:apps`, `serve:apps` and `dev:apps`
- create the `.env` and `.env.development` files that `compose.yaml` reads

## The static server

`serve-static --serveMode csr` reads `config/serve-static.config.mjs`, or else `config/serve-static.config.json`. Both are optional. Another file: `--config <path>`.

```js
// config/serve-static.config.mjs
export default {
  listenHost: '127.0.0.1',
  serveStatics: [{ rootPath: './dist', publicPath: '/' }],
};
```

| Field               | Type                   | Default                                                               | Meaning                                                                                                          |
| ------------------- | ---------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `listenPort`        | `number`               | `PORT`, or 3000                                                       | The port                                                                                                         |
| `listenHost`        | `string`               | every address                                                         | Listen on this address only                                                                                      |
| `serveStatics`      | `ServeStaticConfig[]`  | `[{ rootPath: './dist', publicPath: '/', historyApiFallback: true }]` | The folders to serve. Your list replaces the default                                                             |
| `proxyConfigByPath` | `Record<string, rule>` | none                                                                  | [Requests forwarded to an API](./proxy.md). JSON can't read variables: use the `.mjs` file for a target from one |

Each entry of `serveStatics`. What you leave out takes the default:

| Field                | Type      | Default  | Meaning                                                                                              |
| -------------------- | --------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `rootPath`           | `string`  | `./dist` | The folder, from where the command runs                                                              |
| `publicPath`         | `string`  | `/`      | The URL the files are served at                                                                      |
| `historyApiFallback` | `boolean` | `true`   | A page URL that matches no file gets `<rootPath>/index.html`, so links into a client-routed app work |

The fallback is for pages only: a `GET` or `HEAD` that accepts HTML, for a URL without a file extension. A missing `/js/main.js` is a 404. So is a page asked for with plain `curl`, which doesn't ask for HTML.

The [SSR server](./ssr-server.md) takes the same fields, in its own config. There `rootPath` is `dist/public` by default.

### Serve the app under a path

```js
// config/serve-static.config.mjs
export default {
  serveStatics: [{ rootPath: './dist', publicPath: '/app/' }],
};
```

The build must know the path too: set webpack's `output.publicPath` to `/app/`.

## Port and address

- The port is `listenPort` of the config, else `PORT`, else 3000. Hosting platforms usually set `PORT`.
- The server listens on every address. When a reverse proxy runs on the same machine, set `listenHost: '127.0.0.1'`, so nobody goes around it. In a container leave it out: `127.0.0.1` there can't be reached from outside.

## Crashes and restarts

The server doesn't restart itself. When it crashes, the command exits with a code that is not 0, and what runs it has to start it again: Docker's `--restart`, Kubernetes, systemd.

- An error in a render function is not a crash. The visitor gets a 500, and the error is in the log.
- An error nobody catches, such as in a timer or a promise without `await`, is a crash.
- Don't use `--watch` in production. After a crash it waits for a file to change, and the command never exits.
- On `SIGTERM` and `SIGINT` the server stops at once, and requests in progress are cut. Take the server out of the load balancer first.

## Health check

An address that tells Docker, Kubernetes or a load balancer that the server answers. A server-rendered app gives it itself, before the path for everything:

```ts
// config/ssr-server.config.mts, in renderSSRContentByPath
async '/healthz'() {
  return {
    html: 'ok',
    headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
  };
},
```

For a client-rendered app, ask for a file of the build: a `public/healthz.txt`.

## Reverse proxy

The server speaks plain HTTP and doesn't compress. Put a reverse proxy or a CDN in front of it for HTTPS, compression and caching.

It has to forward the `Host` header and set `X-Forwarded-Proto`: `fullUrl` of [a render function](./ssr-server.md#behind-a-reverse-proxy) is made of them. By itself, nginx sends another `Host` and no `X-Forwarded-Proto`:

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Files are sent with `Cache-Control: public, max-age=0`: the browser asks again each time. The names of the files in `/js` and `/css` change with their content, so the proxy or CDN can let browsers keep those for a year.

## Static hosting

A client-rendered build doesn't need `serve-static`. Upload what is inside `dist` to any static host, and set there:

- **the fallback**: unknown page URLs get `/index.html` with status 200
- **the proxy rules**, if the app has any: `config/proxy.config.mjs` works only with the CLI's servers

## Common mistakes

| You see                                                     | Why                                                              | What to do                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `ms-cli: not found` in the container                        | `@mainset/cli` is in `devDependencies`                           | Move it to `dependencies`                                                          |
| `husky: not found` while the image is built                 | `npm ci --omit=dev` runs the `prepare` script too, without husky | `"prepare": "husky                                                                 |     | true"` |
| `Cannot find module '…/dist/private/ssr-server.config.mjs'` | `dist` is not in the image, or it is a client-rendered build     | Copy `dist`; build and serve with the same `--serveMode`                           |
| `Cannot find module '…/package.json'`                       | The server reads the app's name from it                          | Copy `package.json` too, and start the command in its folder                       |
| The container runs, and nothing answers                     | `listenHost` is `127.0.0.1`                                      | Leave `listenHost` out in containers                                               |
| A changed variable has no effect in the browser             | It was built in                                                  | Build again, see [Environment variables](./environment.md#build-time-and-run-time) |
