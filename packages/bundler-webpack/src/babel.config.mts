import { runtimePathById } from '@mainset/cli/runtime';
import browserslist from 'browserslist';

import { resolveDependencyPath } from './resolve-dependency.mjs';

/**
 * The browsers of the project: its own `.browserslistrc`, or `browserslist` of
 * a package.json, in its folder or above (a monorepo's root). The webpack
 * runtime, cssnano and Autoprefixer read the same.
 */
const BROWSER_TARGETS = browserslist.loadConfig({
  path: runtimePathById.root,
}) ?? {
  // NOTE: without one: the oldest browsers the output has always run in
  chrome: '60',
  firefox: '60',
  safari: '11.1',
  edge: '17',
  ie: '11',
};

const BABEL_CONFIG__BROWSER = {
  presets: [
    [resolveDependencyPath('@babel/preset-env'), { targets: BROWSER_TARGETS }],
    resolveDependencyPath('@babel/preset-react'),
    resolveDependencyPath('@babel/preset-typescript'),
  ],
  plugins: [],
};

// NOTE: the SSR server bundle runs on Node only (never IE11/old browsers), so it
// gets its own, much looser preset-env target instead of inheriting the browser
// one — otherwise server code would be needlessly downleveled to ES5.
const BABEL_CONFIG__NODE = {
  presets: [
    [
      resolveDependencyPath('@babel/preset-env'),
      {
        targets: {
          node: 'current',
        },
      },
    ],
    resolveDependencyPath('@babel/preset-react'),
    resolveDependencyPath('@babel/preset-typescript'),
  ],
  plugins: [],
};

export { BABEL_CONFIG__BROWSER, BABEL_CONFIG__NODE };
