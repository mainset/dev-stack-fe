import { NODE_ENV, type NodeEnv, runtimePathById } from '@mainset/cli/runtime';
import fs from 'fs';
import MiniCssExtractPlugin from 'mini-css-extract-plugin';
import path from 'path';
import type { RuleSetRule, RuleSetUseItem } from 'webpack';
import { merge } from 'webpack-merge';

import { resolveDependencyPath } from '../../../resolve-dependency.mjs';

const CSS_MODULES__LOADER__BY_NODE_ENV: Record<
  NodeEnv,
  { loader: string; options?: Record<string, unknown> }
> = {
  [NODE_ENV.PRODUCTION]: { loader: resolveDependencyPath('css-loader') },
  [NODE_ENV.DEVELOPMENT]: {
    loader: resolveDependencyPath('css-loader'),
    options: {
      modules: {
        // NOTE: the default is a hash alone, which says nothing in the
        // browser's inspector
        localIdentName: '[local]--[hash:base64:5]',
      },
    },
  },
};

const POSTCSS_CONFIG__FILE_NAMES = [
  'postcss.config.cjs',
  'postcss.config.mjs',
  'postcss.config.js',
];

/** The app's `config/postcss.config.{cjs,mjs,js}`. {false}: none, use no plugin. */
const findPostcssConfigPath = () =>
  POSTCSS_CONFIG__FILE_NAMES.map((fileName) =>
    path.join(runtimePathById.config, fileName),
  ).find((configPath) => fs.existsSync(configPath)) ?? false;

// NOTE: loaders run from the last one to the first
const CSS_SOURCE__LOADERS: RuleSetUseItem[] = [
  {
    loader: resolveDependencyPath('postcss-loader'),
    options: { postcssOptions: { config: findPostcssConfigPath() } },
  },
  resolveDependencyPath('sass-loader'),
];

/** The rule of every stylesheet: {*.module.*} files, and the others. */
const createCssRule = ({
  cssModules,
  plainCss,
}: {
  cssModules: RuleSetUseItem[];
  plainCss: RuleSetUseItem[];
}): RuleSetRule => ({
  test: /\.(sa|sc|c)ss$/u,
  oneOf: [
    { test: /\.module\.(sa|sc|c)ss$/u, use: cssModules },
    { use: plainCss },
  ],
});

/** Stylesheets in the browser's build. */
function createWebappCssRule(nodeEnv: NodeEnv) {
  // NOTE: {style-loader} only in development: the page has no styles until its
  // JS runs. https://webpack.js.org/loaders/style-loader/#recommended
  const outputLoader =
    nodeEnv === NODE_ENV.PRODUCTION
      ? MiniCssExtractPlugin.loader
      : resolveDependencyPath('style-loader');

  return createCssRule({
    cssModules: [
      outputLoader,
      CSS_MODULES__LOADER__BY_NODE_ENV[nodeEnv],
      ...CSS_SOURCE__LOADERS,
    ],
    plainCss: [
      outputLoader,
      // NOTE: class names stay as they are: the code uses them as strings
      resolveDependencyPath('css-loader'),
      ...CSS_SOURCE__LOADERS,
    ],
  });
}

/**
 * Stylesheets in the SSR server's build: no CSS, only the class names of CSS
 * Modules, the same as in the browser's build, for the markup.
 */
function createSSRServerCssRule(nodeEnv: NodeEnv) {
  const cssModulesLoader = CSS_MODULES__LOADER__BY_NODE_ENV[nodeEnv];

  return createCssRule({
    cssModules: [
      {
        ...cssModulesLoader,
        options: merge(cssModulesLoader.options ?? {}, {
          modules: { exportOnlyLocals: true },
        }),
      },
      ...CSS_SOURCE__LOADERS,
    ],
    plainCss: [resolveDependencyPath('null-loader')],
  });
}

export { createSSRServerCssRule, createWebappCssRule };
