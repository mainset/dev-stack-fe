import { generateCsrDevServerWebappEnvBasedConfig } from './csr-dev-server.generator.mjs';
import { resolveWebAppPaths } from './webapp-paths.mjs';

// NOTE: the config {ms-cli} serves a client-rendered app with, when the app has
// no {config/webpack.config.mjs}
export default generateCsrDevServerWebappEnvBasedConfig(resolveWebAppPaths());
