import { withWebappPublicPath } from './ssr-server.generator.mjs';
import { generateSsrEnvBasedConfigs } from './ssr-webapp.generator.mjs';
import { resolveWebAppPaths } from './webapp-paths.mjs';

const [ssrServerConfig, ssrWebappConfig] =
  generateSsrEnvBasedConfigs(resolveWebAppPaths());

// NOTE: the config {ms-cli} runs an SSR app with, when the app has no
// {config/webpack.config.mjs}
export default [
  withWebappPublicPath(ssrServerConfig, ssrWebappConfig),
  ssrWebappConfig,
];
