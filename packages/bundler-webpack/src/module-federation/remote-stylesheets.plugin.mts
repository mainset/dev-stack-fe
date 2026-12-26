import type { Compiler } from 'webpack';

import { SSR_STYLESHEETS_FILENAME } from './module-federation.chunk.mjs';
import type { SSRStylesheetsByExpose } from './module-federation.types.mjs';
import { emitRemoteAssetsFile } from './remote-assets.chunk.mjs';

type SSRStylesheet = SSRStylesheetsByExpose[string][number];

// Records, per exposed module, the stylesheets an SSR host must have in its
// page <head> before that module's markup is first painted — the file the
// host's SSR reads to avoid a flash of unstyled content (FOUC).
//
// Why a host needs it: the exposed module's CSS lives in the remote's async
// chunk and is only requested by Module Federation's browser runtime AFTER JS
// runs, while the host's SSR HTML already carries the markup. Nothing in that
// HTML points at the CSS, so the page paints unstyled until the chunk loads.
//
// Output ({ssr-stylesheets.json}), per stylesheet its URL and its text:
//   { "./routes": [{ "href": "https://cdn.example/landing/prod/css/806.0116.min.css", "content": "…" }] }
// - `href` is what webpack's CSS loader compares against. A <link href> or a
//   <style data-href> with that URL counts as the chunk's CSS being on the
//   page already, so it isn't fetched again after hydration.
// - `content` lets the host inline the CSS (<style data-href>) instead of
//   linking it: a <link> holds first paint until the file arrives from the
//   remote's origin, an extra connection on the critical path. The URLs in it
//   must be absolute as well (they are, with an absolute publicPath): inlined,
//   they resolve against the page, not against the stylesheet.
class RemoteStylesheetsPlugin {
  apply(compiler: Compiler) {
    emitRemoteAssetsFile(compiler, {
      pluginName: 'RemoteStylesheetsPlugin',
      filename: SSR_STYLESHEETS_FILENAME,
      assetType: 'css',
      toJson: ({ url, readContent }): SSRStylesheet => ({
        href: url,
        content: readContent(),
      }),
      whatIsMissing:
        "this remote's markup paints unstyled on the pages its hosts render on their server",
    });
  }
}

export { RemoteStylesheetsPlugin };
