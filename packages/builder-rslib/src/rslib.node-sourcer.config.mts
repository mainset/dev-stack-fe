import '@mainset/cli/process-env-type';
import { NODE_ENV, runtimePathById } from '@mainset/cli/runtime';
import { defineConfig } from '@rslib/core';
import path from 'path';

import { initRslibConfigGenerator } from './utils.mjs';

// NOTE: there is no sense in minimizing {*.min.js} / {*.min.css} output files in node package
// during development debugging complete JS code / full CSS class gives a better dev experience
// the bundler of the final web app should be responsible for the minification of the final output files
const nodeSourcerCommonPresetRslib = defineConfig({
  mode: process.env.NODE_ENV || NODE_ENV.PRODUCTION,
  lib: [
    {
      format: 'esm',
      // OutBase: runtimePathById.dist,
      output: {
        filename: {
          js: '[name].mjs',
        },
        distPath: {
          root: path.join(runtimePathById.dist, 'esm'),
        },
      },
      autoExternal: {
        // NOTE: bundle source of node_modules from dependencies into the lib build
        dependencies: false,
        devDependencies: true,
        peerDependencies: true,
        optionalDependencies: true,
      },
    },
    {
      format: 'cjs',
      // OutBase: runtimePathById.dist,
      output: {
        filename: {
          js: '[name].cjs',
        },
        distPath: {
          root: path.join(runtimePathById.dist, 'cjs'),
        },
      },
      autoExternal: {
        // NOTE: bundle source of of node_modules from dependencies into the lib build
        dependencies: false,
        devDependencies: true,
        peerDependencies: true,
        optionalDependencies: true,
      },
    },
  ],
  source: {
    entry: {
      index: process.env.MS_CLI__RSLIB_BUNDLESS_MODE
        ? // NOTE: the {.replace} is required to make the path work on Windows OS
          path.join(runtimePathById.src, '/**/*').replace(/\\/gu, '/')
        : path.join(runtimePathById.src, 'index.mts'),
    },
  },
  output: {
    target: 'node',
    distPath: {
      root: runtimePathById.dist,
    },
    // NOTE: `ms-cli node-sourcer` owns cleaning {dist}: `build` purges it first,
    // `watch` keeps it. Rslib's own clean ('auto') would empty {dist/esm} and
    // {dist/cjs} as a watch starts, and for that moment the packages and apps
    // importing this one (often started in parallel) find its files missing.
    cleanDistPath: false,
  },
});

const generateNodeSourcerRslibConfig = initRslibConfigGenerator(
  nodeSourcerCommonPresetRslib,
);

export { generateNodeSourcerRslibConfig, nodeSourcerCommonPresetRslib };

// NOTE: the default export is used to point config file in {mainset-cli}
export default nodeSourcerCommonPresetRslib;
