import type { Compiler } from 'webpack';

import { SSR_SCRIPTS_FILENAME } from './module-federation.chunk.mjs';
import { emitRemoteAssetsFile } from './remote-assets.chunk.mjs';

// Records, per exposed module, the URLs of the browser scripts it needs to
// run — the file an SSR host's server reads to have the browser preload them
// with the page (buildRemoteHeadTags, ./ssr-head).
//
// Why a host needs it: the browser otherwise only finds a remote's scripts
// one after another — its remoteEntry.js once the host's own startup code
// runs, then each exposed module's chunks once the host imports it. Every
// step is another round trip; on a phone, seconds between the page painting
// (server-rendered) and it working (hydrated).
//
// Output ({ssr-scripts.json}):
//   { "./routes": ["https://cdn.example/landing/prod/js/167.c183.min.js", …] }
class RemoteScriptsPlugin {
  apply(compiler: Compiler) {
    emitRemoteAssetsFile(compiler, {
      pluginName: 'RemoteScriptsPlugin',
      filename: SSR_SCRIPTS_FILENAME,
      assetType: 'js',
      toJson: ({ url }) => url,
      whatIsMissing: "the hosts won't preload this remote's scripts",
    });
  }
}

export { RemoteScriptsPlugin };
