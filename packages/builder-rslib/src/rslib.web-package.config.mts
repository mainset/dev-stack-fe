import '@mainset/cli/process-env-type';
import { runtimePathById } from '@mainset/cli/runtime';
import { merge } from '@mainset/toolkit-js';
import { pluginSass } from '@rsbuild/plugin-sass';
import browserslist from 'browserslist';
import fs from 'fs';
import path from 'path';

import { nodeSourcerCommonPresetRslib } from './rslib.node-sourcer.config.mjs';
import { initRslibConfigGenerator } from './utils.mjs';

const browserTargets = browserslist.loadConfig({ path: runtimePathById.root });

/** The package's name, in the hash of its CSS Modules' class names. */
function getPackageName() {
  const packageJsonPath = path.join(runtimePathById.root, 'package.json');

  return fs.existsSync(packageJsonPath)
    ? String(JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).name ?? '')
    : '';
}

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
      // NOTE: one file for each entry: with one name for all, a second entry with
      // styles stops the build
      css: ({ chunk }) =>
        chunk?.name && chunk.name !== 'index'
          ? 'css/[name].css'
          : 'css/main.css',
    },
  },
  plugins: [pluginSass()],
  tools: {
    cssLoader: {
      modules: {
        // NOTE: {import * as styles from './button.module.css'}: a name nothing uses
        // can be dropped. There is no default export then
        namedExport: true,
        // NOTE: the hash is made of the file's path in the package and the class:
        // `src/button/button.module.scss` of two packages would style each other
        localIdentHashSalt: getPackageName(),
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
