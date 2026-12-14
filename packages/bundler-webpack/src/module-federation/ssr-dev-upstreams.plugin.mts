import type { Compiler } from 'webpack';

const PLUGIN_NAME = 'SSRDevUpstreamsPlugin';

// NOTE: set by @mainset/cli's SSR dev server while it compiles: the name of
// the file to write. Read from the environment, not imported from the CLI, so
// either package works with an older version of the other (no file, or nobody
// reading it: the host just doesn't follow its remotes' rebuilds).
// Keep in sync with {SSR_DEV__UPSTREAMS_FILENAME_ENV} in @mainset/cli
// (services/ssr-dev-server/ssr-dev-protocol.mts).
const SSR_DEV__UPSTREAMS_FILENAME_ENV = 'MS_CLI__SSR_DEV__UPSTREAMS_FILENAME';

interface SSRDevUpstream {
  name: string;
  /** A file the upstream's dev server serves: here, the remote's `ssr-remoteEntry.js`. */
  url: string;
}

/**
 * Tells @mainset/cli's SSR dev server which dev servers an SSR host's server
 * code loads at runtime: its remotes. The dev server then waits for their
 * first build, and starts the host's server again whenever one rebuilds —
 * otherwise the host keeps rendering the code it loaded at startup.
 * Writes `{ upstreams: [{ name, url }] }` next to the compiled SSR config;
 * outside the dev server, nothing.
 */
class SSRDevUpstreamsPlugin {
  private readonly upstreams: SSRDevUpstream[];

  constructor(upstreams: SSRDevUpstream[]) {
    this.upstreams = upstreams;
  }

  apply(compiler: Compiler) {
    const upstreamsFilename = process.env[SSR_DEV__UPSTREAMS_FILENAME_ENV];

    if (!upstreamsFilename) {
      return;
    }

    compiler.hooks.thisCompilation.tap(PLUGIN_NAME, (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: PLUGIN_NAME,
          stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL,
        },
        () => {
          compilation.emitAsset(
            upstreamsFilename,
            new compiler.webpack.sources.RawSource(
              JSON.stringify({ upstreams: this.upstreams }, null, 2),
            ),
          );
        },
      );
    });
  }
}

export { SSRDevUpstreamsPlugin };
