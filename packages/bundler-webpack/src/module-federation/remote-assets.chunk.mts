import type { Compiler } from 'webpack';

const MODULE_FEDERATION_MANIFEST_FILENAME = 'mf-manifest.json';

// NOTE: only the part of Module Federation's manifest read here.
interface ModuleFederationManifest {
  metaData: { publicPath?: string };
  exposes: {
    path: string;
    assets: { js: { sync: string[] }; css: { sync: string[] } };
  }[];
}

interface RemoteAsset {
  /** Exactly `publicPath + file`: what the remote's runtime requests */
  url: string;
  /** The file's final text */
  readContent: () => string;
}

interface RemoteAssetsFileParams {
  pluginName: string;
  /** The JSON file to write: {exposed module: its assets} */
  filename: string;
  assetType: 'js' | 'css';
  toJson: (asset: RemoteAsset) => unknown;
  /** What the hosts miss without the file, for the warning */
  whatIsMissing: string;
}

/**
 * Writes {filename}: for every module a remote exposes, the assets it needs to
 * start. The remote's hosts read it on their server (./ssr-head).
 *
 * NOTE: derived from Module Federation's own manifest rather than re-walking
 * the chunk graph, so "which asset belongs to which expose" stays MF's answer.
 * Not shipped as-is because the manifest is not a stable contract: the webapp
 * and the SSR container are two compilations writing the SAME
 * `mf-manifest.json` into the same folder (last one wins), and the SSR one has
 * no CSS at all (CSS is nulled out on the server) and other scripts. So it is
 * read from THIS compilation, the webapp's, never from the disk.
 *
 * NOTE: only `sync` assets — what the module needs to start. Those of its
 * lazily loaded chunks (`async`) are requested when that chunk is.
 */
function emitRemoteAssetsFile(
  compiler: Compiler,
  {
    pluginName,
    filename,
    assetType,
    toJson,
    whatIsMissing,
  }: RemoteAssetsFileParams,
) {
  const { Compilation, WebpackError, sources } = compiler.webpack;

  compiler.hooks.thisCompilation.tap(pluginName, (compilation) => {
    const reportError = (message: string) =>
      compilation.errors.push(new WebpackError(`${pluginName}: ${message}`));

    compilation.hooks.processAssets.tap(
      {
        name: pluginName,
        // NOTE: Module Federation emits its manifest at
        // PROCESS_ASSETS_STAGE_OPTIMIZE_TRANSFER (3000) — this has to run
        // after. Late enough, too, for the assets to be final.
        stage: Compilation.PROCESS_ASSETS_STAGE_REPORT,
      },
      () => {
        const manifestAsset = compilation.getAsset(
          MODULE_FEDERATION_MANIFEST_FILENAME,
        );

        if (!manifestAsset) {
          reportError(
            `${MODULE_FEDERATION_MANIFEST_FILENAME} was not emitted — is Module Federation's manifest disabled?`,
          );

          return;
        }

        const {
          metaData: { publicPath },
          exposes,
        }: ModuleFederationManifest = JSON.parse(
          manifestAsset.source.source().toString(),
        );

        // NOTE: 'auto' is only worked out in the browser — no URL to give.
        // A warning, not an error: the remote itself works.
        if (!publicPath || publicPath === 'auto') {
          compilation.warnings.push(
            new WebpackError(
              `${pluginName}: output.publicPath is "auto" — ${filename} needs a real one to list URLs, so ${whatIsMissing}.`,
            ),
          );

          return;
        }

        const readContent = (file: string) => {
          const asset = compilation.getAsset(file);

          if (!asset) {
            reportError(
              `${MODULE_FEDERATION_MANIFEST_FILENAME} lists ${file}, which was not emitted.`,
            );
          }

          return asset?.source.source().toString() ?? '';
        };

        const assetsByExpose = Object.fromEntries(
          exposes.map(({ path, assets }) => [
            path,
            assets[assetType].sync.map((file) =>
              toJson({
                url: `${publicPath}${file}`,
                readContent: () => readContent(file),
              }),
            ),
          ]),
        );

        compilation.emitAsset(
          filename,
          new sources.RawSource(`${JSON.stringify(assetsByExpose, null, 2)}\n`),
        );
      },
    );
  });
}

export { emitRemoteAssetsFile };
