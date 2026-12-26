import type { CookieOptions } from 'express';
import type { IncomingHttpHeaders } from 'http';
import { pathToFileURL } from 'url';

import { parseCliOptions } from '../../runtime/index.mjs';
import type { ExpressBaseAppConfig } from '../express-base-app/index.mjs';

// Step-1: parse CLI arguments

const options = parseCliOptions([
  {
    commanderFlags: '--ssrServerConfig <path>',
    description: 'Path to ./config/ssr-server.config.mts config file',
  },
]);

interface SSRRenderCookie {
  name: string;
  value: string;
  options?: CookieOptions;
}

// NOTE: a render function always resolves with this object rather than a bare
// HTML string, so that every render has one place to describe its response and
// {ssr-server.mts} has a single shape to handle. Only {html} is required — the
// rest defaults to what a plain {200} HTML response would have been.
interface SSRRenderResult {
  html: string;
  // NOTE: defaults to {200}. Needed when the render resolved a non-200 outcome
  // in-place instead of throwing — e.g. a React Router tree whose
  // {errorElement} catches a loader's {throw new Response(..., { status })} and
  // renders the boundary itself, so the status code never reaches Express
  // unless the render function reports it back.
  status?: number;
  // NOTE: applied with {res.set()} before sending — e.g. a {Cache-Control} or
  // {Content-Language} value the render resolved per request.
  headers?: Record<string, string | string[]>;
  // NOTE: applied with {res.cookie()} before sending — e.g. a locale or session
  // cookie the render decided on.
  cookies?: SSRRenderCookie[];
}

// NOTE: what a render function receives per request. {reqHeaders} carries the
// raw request headers so a render can resolve request-dependent things
// server-side — {Accept-Language} for locale selection, {Cookie} for a
// persisted preference. Named to match {reqUrl}: both describe the incoming
// request, as opposed to {SSRRenderResult.headers}, which is what goes back
// out in the response. Additive: renders that ignore it keep working
// unchanged.
interface SSRRenderParams {
  reqUrl: string;
  fullUrl: string;
  reqHeaders: IncomingHttpHeaders;
}

interface SSRConfigParams extends Partial<ExpressBaseAppConfig> {
  renderSSRContentByPath: Record<
    string, // URL path to render SSR content
    (_params: SSRRenderParams) => Promise<SSRRenderResult>
  >;
}

// Step-2: load SSR server config — once. Express registers its routes from it
// (see ssr-server.mts).
// NOTE: in development, every build gets a process of its own (see
// ../ssr-dev-server), which loads the config of that build once, the same as
// production: nothing here ever loads it again.
// NOTE: a file URL, not a path — on Windows {import()} reads the drive letter
// of `C:\...` as a URL scheme (ERR_UNSUPPORTED_ESM_URL_SCHEME).
async function importSSRServerConfig(): Promise<SSRConfigParams> {
  const ssrServerConfigPath: string = options.ssrServerConfig;

  const importedSSRServerConfig: SSRConfigParams | undefined = (
    await import(pathToFileURL(ssrServerConfigPath).href)
  ).default;

  if (!importedSSRServerConfig?.renderSSRContentByPath) {
    throw new Error(
      `"${ssrServerConfigPath}" has no default export with {renderSSRContentByPath}.`,
    );
  }

  return importedSSRServerConfig;
}

const ssrServerConfig: SSRConfigParams = await importSSRServerConfig();

export { ssrServerConfig };
export type {
  SSRConfigParams,
  SSRRenderCookie,
  SSRRenderParams,
  SSRRenderResult,
};
