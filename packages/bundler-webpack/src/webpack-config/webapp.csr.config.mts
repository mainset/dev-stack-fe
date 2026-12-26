import { generateCsrWebappEnvBasedConfig } from './csr-webapp.generator.mjs';
import { resolveWebAppPaths } from './webapp-paths.mjs';

// NOTE: the config {ms-cli} builds a client-rendered app with, when the app has
// no {config/webpack.config.mjs}
export default generateCsrWebappEnvBasedConfig(resolveWebAppPaths());
