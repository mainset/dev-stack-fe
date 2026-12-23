import {
  defineConfig,
  mergeConfig,
  vitestMainsetConfig,
} from './packages/cli/dist/esm/testing/vitest.config.mjs';

// NOTE: what `ms-cli init` copies into a new project: its tests are that
// project's, they can't run here
const INIT_TEMPLATES_GLOB = '**/commands/init/templates/**';

export default mergeConfig(
  vitestMainsetConfig,
  defineConfig({
    test: {
      exclude: [INIT_TEMPLATES_GLOB],
      coverage: { exclude: [INIT_TEMPLATES_GLOB] },
    },
  }),
);
