// NOTE: aliased so that a bare {Response} in this file unambiguously means the
// global fetch Response — which is what a thrown redirect / error actually is.
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';
import path from 'path';

import { runtimePathById } from '../../runtime/index.mjs';
import { ExpressBaseApp } from '../express-base-app/index.mjs';
import { ssrDevRender } from './ssr-dev-render.mjs';
import type { SSRRenderResult } from './ssr-server-config-loader.mjs';
import { ssrServerConfig } from './ssr-server-config-loader.mjs';

// NOTE: {content-length} is left to express, which recomputes it for the body
// actually sent; {set-cookie} is re-applied separately (see sendThrownResponse).
const SKIPPED_THROWN_RESPONSE_HEADERS = ['content-length', 'set-cookie'];

const {
  renderSSRContentByPath,
  serveStatics = [{}],
  ...customExpressConfig
} = ssrServerConfig;

const expressBaseApp = new ExpressBaseApp({
  ...customExpressConfig,
  // !IMPORTANT: not {ExpressBaseApp}'s own default, the whole {dist}: an SSR build
  // has the server's code in {dist/private}, and anyone could download it
  serveStatics: serveStatics.map((serveStaticConfig) => ({
    rootPath: path.join(runtimePathById.dist, 'public'),
    ...serveStaticConfig,
  })),
});
const { app } = expressBaseApp;

// NOTE: in production the SSR server usually sits behind a reverse proxy that
// ends TLS (e.g. Cloudflare → Caddy → here), so the connection this process
// sees is plain http. Trusting the proxy's {X-Forwarded-Proto} is what makes
// {req.protocol} — and so {fullUrl} below — `https`; otherwise every absolute
// URL a render builds from it (canonical, hreflang, …) points at http://.
// !IMPORTANT: trusted only from loopback / private networks (where a proxy in
// front of this process connects from, e.g. a Docker network) — NOT `true`,
// which would let any client that reaches the server directly fake it.
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

// NOTE: no CORS — a page is only ever loaded from its own site, so no other
// origin's scripts need to read it (or anything proxied here). It used to be
// `app.use(cors())`, which let any website read every page and proxied path
// and approved preflights for every method; see ExpressBaseApp for how
// cross-origin files are handled in development instead.

function sendSSRRenderResult(
  res: ExpressResponse,
  { html, status = 200, headers, cookies }: SSRRenderResult,
) {
  if (headers) {
    res.set(headers);
  }

  cookies?.forEach(({ name, value, options = {} }) => {
    res.cookie(name, value, options);
  });

  res
    .status(status)
    .send(
      ssrDevRender
        ? ssrDevRender.injectClient(html, res.get('Content-Type'))
        : html,
    );
}

async function sendThrownResponse(
  res: ExpressResponse,
  thrownResponse: Response,
) {
  // NOTE: forward whatever the app author put on the thrown Response before
  // answering — a redirect that also sets a session cookie has to keep it.
  // {set-cookie} goes through {getSetCookie()} because {Headers.forEach()}
  // collapses repeated set-cookie headers into a single comma-joined value that
  // browsers reject.
  thrownResponse.headers.forEach((headerValue, headerName) => {
    if (!SKIPPED_THROWN_RESPONSE_HEADERS.includes(headerName.toLowerCase())) {
      res.set(headerName, headerValue);
    }
  });

  thrownResponse.headers.getSetCookie().forEach((setCookieHeader) => {
    res.append('Set-Cookie', setCookieHeader);
  });

  const location = thrownResponse.headers.get('Location');

  // NOTE: keyed off an actual {Location} header rather than off the {3xx} range
  // alone — {304} / {305} / {306} sit in that range but carry no redirect
  // target. Covers permanent ({301} / {308}) and temporary ({302} / {303} /
  // {307}) redirects alike, not just {302}.
  if (location && thrownResponse.status >= 300 && thrownResponse.status < 400) {
    res.redirect(thrownResponse.status, location);

    return;
  }

  // NOTE: any other thrown Response — e.g. a route loader's
  // {throw new Response('Not Found', { status: 404 })} — gets its real status
  // surfaced instead of falling through to the generic {500} below. The body is
  // read because {statusText} defaults to an empty string in node, so otherwise
  // that {404} would reach the client as the literal string {Error}.
  const body = await thrownResponse.text();

  res
    .status(thrownResponse.status)
    .send(body || thrownResponse.statusText || 'Error');
}

// Get all path which is not starts from api
Object.entries(renderSSRContentByPath).forEach(
  ([renderSSRContentPath, renderSSRContent]) => {
    app.get(
      renderSSRContentPath,
      async (req: ExpressRequest, res: ExpressResponse) => {
        try {
          // Construct the full URL for the incoming request
          const fullUrl = `${req.protocol}://${req.get('host')}${req.url}`;

          const renderResult = await renderSSRContent({
            reqUrl: req.url,
            fullUrl,
            // NOTE: the raw request headers, so a render can resolve things that
            // are only knowable from the request itself — {Accept-Language} for
            // picking a locale, {Cookie} for a persisted preference. Without
            // this, an SSR render has no way to tell one visitor from another
            // and has to fall back to a fixed default, which then has to be
            // corrected client-side (a visible flash, and the wrong locale is
            // what crawlers see).
            reqHeaders: req.headers,
          });

          sendSSRRenderResult(res, renderResult);
        } catch (error) {
          // NOTE: both react-router's {redirect()} and a route loader's
          // {throw new Response(...)} surface here as a global fetch Response.
          if (error instanceof Response) {
            await sendThrownResponse(res, error);

            return;
          }

          console.error(error);
          res
            .status(500)
            .send(
              ssrDevRender
                ? ssrDevRender.renderErrorPage(error)
                : 'Internal Server Error',
            );
        }
      },
    );
  },
);

if (ssrDevRender) {
  const { listenOptions, reportListening } = ssrDevRender;

  expressBaseApp.startListening({
    ...listenOptions,
    onListening: (address) =>
      reportListening(address, {
        listenPort: expressBaseApp.listenPort,
        listenHost: expressBaseApp.listenHost,
      }),
  });
} else {
  expressBaseApp.startListening();
}
