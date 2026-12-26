import '@mainset/cli/process-env-type';
import { NODE_ENV, runtimePathById } from '@mainset/cli/runtime';
import fs from 'fs';
import path from 'path';

import { pluginSourceSvg } from './source-svg.plugin.mjs';
import type { RslibPresetConfig } from './utils.mjs';
import { initRslibConfigGenerator, toSourceGlob } from './utils.mjs';

const BUNDLE_ENTRY__FILE_NAMES = ['index.mts', 'index.ts', 'index.tsx'];

/** What a bundle starts from: `src/index.{mts,ts,tsx}`. */
function findBundleEntryPath() {
  const entryPaths = BUNDLE_ENTRY__FILE_NAMES.map((fileName) =>
    path.join(runtimePathById.src, fileName),
  );

  // NOTE: with none of them, Rslib says that the first one is missing
  return (
    entryPaths.find((entryPath) => fs.existsSync(entryPath)) ??
    path.join(runtimePathById.src, 'index.mts')
  );
}

// NOTE: without it, the folders in {dist/esm} start at the deepest folder that holds
// every source file, while those of {dist/types} always start at {src}
const BUNDLESS_OUT_BASE = process.env.MS_CLI__RSLIB_BUNDLESS_MODE
  ? { outBase: runtimePathById.src }
  : {};

// NOTE: there is no sense in minimizing {*.min.js} / {*.min.css} output files in node package
// during development debugging complete JS code / full CSS class gives a better dev experience
// the bundler of the final web app should be responsible for the minification of the final output files
const nodeSourcerCommonPresetRslib: RslibPresetConfig = {
  mode: process.env.NODE_ENV || NODE_ENV.PRODUCTION,
  lib: [
    {
      format: 'esm',
      ...BUNDLESS_OUT_BASE,
      output: {
        filename: {
          js: '[name].mjs',
        },
        distPath: {
          root: path.join(runtimePathById.dist, 'esm'),
        },
      },
    },
    {
      format: 'cjs',
      ...BUNDLESS_OUT_BASE,
      output: {
        filename: {
          js: '[name].cjs',
        },
        distPath: {
          root: path.join(runtimePathById.dist, 'cjs'),
        },
      },
    },
  ],
  source: {
    entry: {
      index: process.env.MS_CLI__RSLIB_BUNDLESS_MODE
        ? [
            toSourceGlob('**/*'),
            // NOTE: tests run from source, they don't ship
            `!${toSourceGlob('**/__tests__/**')}`,
          ]
        : findBundleEntryPath(),
    },
  },
  output: {
    target: 'node',
    autoExternal: {
      // NOTE: bundle source of node_modules from dependencies into the lib build
      dependencies: false,
      devDependencies: true,
      peerDependencies: true,
      optionalDependencies: true,
    },
    distPath: {
      root: runtimePathById.dist,
    },
    // NOTE: `ms-cli node-sourcer` owns cleaning {dist}: `build` purges it first,
    // `watch` keeps it. Rslib's own clean ('auto') would empty {dist/esm} and
    // {dist/cjs} as a watch starts, and for that moment the packages and apps
    // importing this one (often started in parallel) find its files missing.
    cleanDistPath: false,
  },
  plugins: [pluginSourceSvg()],
};

const generateNodeSourcerRslibConfig = initRslibConfigGenerator(
  nodeSourcerCommonPresetRslib,
);

export { generateNodeSourcerRslibConfig, nodeSourcerCommonPresetRslib };

// NOTE: the default export is used to point config file in {mainset-cli}
export default nodeSourcerCommonPresetRslib;
