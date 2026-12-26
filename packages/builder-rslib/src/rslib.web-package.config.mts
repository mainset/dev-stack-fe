import '@mainset/cli/process-env-type';
import { runtimePathById } from '@mainset/cli/runtime';
import { merge } from '@mainset/toolkit-js';
import { pluginSass } from '@rsbuild/plugin-sass';
import browserslist from 'browserslist';

import { nodeSourcerCommonPresetRslib } from './rslib.node-sourcer.config.mjs';
import { initRslibConfigGenerator } from './utils.mjs';

const browserTargets = browserslist.loadConfig({ path: runtimePathById.root });

// NOTE: there is no sense in minimizing {*.min.js} / {*.min.css} output files in node package
// during development debugging complete JS code / full CSS class gives a better dev experience
// the bundler of the final web app should be responsible for the minification of the final output files
const webPackageCommonPresetRslib = merge(nodeSourcerCommonPresetRslib, {
  lib: [],
  output: {
    target: 'web',
    // NOTE: Rslib doesn't read the project's `.browserslistrc`: without this, and
    // without that file, it leaves the syntax as it is ('esnext')
    ...(browserTargets && { overrideBrowserslist: browserTargets }),
    filename: {
      css: 'css/main.css',
    },
  },
  plugins: [pluginSass()],
  tools: {
    cssLoader: {
      modules: {
        // Support CSS Modules syntax as {import styles from './styles.module.css'}
        namedExport: true,
      },
    },
  },
});

const generateWebPackageRslibConfig = initRslibConfigGenerator(
  webPackageCommonPresetRslib,
);

export { generateWebPackageRslibConfig, webPackageCommonPresetRslib };

// NOTE: the default export is used to point config file in {mainset-cli}
export default webPackageCommonPresetRslib;
