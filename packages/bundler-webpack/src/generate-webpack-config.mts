import type { Configuration } from 'webpack';
import type { Configuration as DevServerConfig } from 'webpack-dev-server';
import { merge } from 'webpack-merge';

import {
  generateCsrDevServerWebappEnvBasedConfig,
  withHistoryFallbackToPage,
} from './webpack-config/csr-dev-server.generator.mjs';
import { withWebappPublicPath } from './webpack-config/ssr-server.generator.mjs';
import { generateSsrEnvBasedConfigs } from './webpack-config/ssr-webapp.generator.mjs';
import type { WebAppPaths } from './webpack-config/webapp-paths.mjs';
import { resolveWebAppPaths } from './webpack-config/webapp-paths.mjs';

/** A webpack config, with the options of its dev server in {devServer}. */
type WebAppWebpackConfig = Configuration & DevServerConfig;

/**
 * What one build has more than the generated config: merged into it, or a
 * function that gets it and returns the final one, for what merging can't do
 * (take a rule out, replace a list).
 */
type WebpackConfigExtension =
  WebAppWebpackConfig | ((config: Configuration) => Configuration);

interface GenerateWebpackConfigOptions {
  /**
   * The app's conventional files (entries, HTML template, SSR server config, global styles),
   * each defaulting to the app's own: a package that brings the app engine points them at its
   * own files
   */
  paths?: Partial<WebAppPaths>;
  /** For one of the builds only, after the config that is for all of them */
  extend?: {
    /** The SSR server's: code that runs on Node. Not used in CSR mode */
    ssrServer?: WebpackConfigExtension | undefined;
    /** The browser's, in both modes */
    webapp?: WebpackConfigExtension | undefined;
  };
}

const extendWebpackConfig = (
  config: Configuration,
  ...extensions: (WebpackConfigExtension | undefined)[]
): Configuration =>
  extensions.reduce<Configuration>(
    (extendedConfig, extension = {}) =>
      typeof extension === 'function'
        ? extension(extendedConfig)
        : merge(extendedConfig, extension),
    config,
  );

const generateEnvBasedWebpackConfig = (
  extendedWebpackConfig: WebAppWebpackConfig = {},
  // NOTE: by default the app's files are read from the app being built ({process.cwd()}).
  // Custom {paths} serve packages that ship the app themselves (e.g. {@mainset/docs-kit}):
  // their entries, template and SSR server config live in the package, not in the app.
  { paths, extend = {} }: GenerateWebpackConfigOptions = {},
) => {
  const webAppPaths = resolveWebAppPaths(paths);
  const msCliWebpackServeMode = process.env.MS_CLI__WEBPACK_SERVE_MODE;

  switch (msCliWebpackServeMode) {
    case 'ssr': {
      const [ssrServerEnvBasedConfig, ssrWebappEnvBasedConfig] =
        generateSsrEnvBasedConfigs(webAppPaths);

      const ssrWebappConfig = extendWebpackConfig(
        ssrWebappEnvBasedConfig,
        extendedWebpackConfig,
        extend.webapp,
      );

      return [
        withWebappPublicPath(
          extendWebpackConfig(
            ssrServerEnvBasedConfig,
            extendedWebpackConfig,
            extend.ssrServer,
          ),
          ssrWebappConfig,
        ),
        ssrWebappConfig,
      ];
    }

    case 'csr':
      return withHistoryFallbackToPage(
        extendWebpackConfig(
          generateCsrDevServerWebappEnvBasedConfig(webAppPaths),
          extendedWebpackConfig,
          extend.webapp,
        ),
      );
    default:
      throw new Error(
        `Unknown MS_CLI__WEBPACK_SERVE_MODE: ${msCliWebpackServeMode}. Expected 'ssr' or 'csr'.`,
      );
  }
};

export { extendWebpackConfig, generateEnvBasedWebpackConfig };
export type {
  GenerateWebpackConfigOptions,
  WebAppWebpackConfig,
  WebpackConfigExtension,
};
