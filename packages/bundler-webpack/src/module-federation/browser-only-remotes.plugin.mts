import type { Compiler } from 'webpack';

import type { ModuleFederationConfig } from './module-federation.types.mjs';

/**
 * What an SSR host's server gets instead of its browser-only remotes: an
 * `import()` that fails. A `React.lazy` component in a `<Suspense>` then
 * renders its fallback on the server, and the remote in the browser. Without
 * it, webpack looks for a package named like the remote and the build fails.
 */
class BrowserOnlyRemotesPlugin {
  private readonly remoteNames: string[];

  constructor(remotes: ModuleFederationConfig['remotes'] = {}) {
    this.remoteNames = Object.entries(remotes)
      .filter(([, { browserOnly }]) => browserOnly)
      .map(([remoteName]) => remoteName);
  }

  apply(compiler: Compiler) {
    if (this.remoteNames.length === 0) {
      return;
    }

    new compiler.webpack.ExternalsPlugin(
      'promise',
      ({ request }, callback: (error?: null, external?: string) => void) => {
        const isBrowserOnly = this.remoteNames.some(
          (remoteName) =>
            request === remoteName || request?.startsWith(`${remoteName}/`),
        );

        if (!isBrowserOnly) {
          callback();

          return;
        }

        const message = `"${request}" is of a browser-only Module Federation remote: the server doesn't load it.`;

        callback(null, `Promise.reject(new Error(${JSON.stringify(message)}))`);
      },
    ).apply(compiler);
  }
}

export { BrowserOnlyRemotesPlugin };
