import type { RuleSetRule } from 'webpack';

import {
  BABEL_CONFIG__BROWSER,
  BABEL_CONFIG__NODE,
} from '../../../babel.config.mjs';
import { resolveDependencyPath } from '../../../resolve-dependency.mjs';

const createBabelLoaderRule = (
  options: Record<string, unknown>,
): RuleSetRule => ({
  test: /\.((ts|mts|tsx)|(js|mjs|jsx))$/u,
  exclude: /node_modules/u,
  use: {
    loader: resolveDependencyPath('babel-loader'),
    options,
  },
});

const BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT: RuleSetRule =
  createBabelLoaderRule(BABEL_CONFIG__BROWSER);

// NOTE: dedicated rule for the SSR server bundle (target: 'node') so it uses
// {BABEL_CONFIG__NODE} instead of the browser-targeted preset-env config
const SSR_SERVER_BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT: RuleSetRule =
  createBabelLoaderRule(BABEL_CONFIG__NODE);

const IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS: RuleSetRule[] = [
  {
    test: /\.(avif|gif|ico|jpe?g|png|svg|webp)$/iu,
    exclude: /\.source\.svg$/u,
    type: 'asset/resource',
    generator: {
      // NOTE: written to `<output.path>/assets/images/`, loaded from
      // `<output.publicPath>assets/images/`. `[ext]` already includes the dot.
      filename: 'assets/images/[name].[contenthash:8][ext]',
      // NOTE: replaced by the folder in {filename} above — the only option
      // webpack applies to both the file and its URL. {outputPath} never
      // reaches the URL, and a {publicPath} here REPLACES {output.publicPath}:
      // a relative one resolves against the page's URL, which breaks on nested
      // routes (/en/docninja → /en/assets/images/…) and for Module Federation
      // remotes, whose images live on their own origin (CDN), not the host's.
      // NOTE: the following paths are relative to the webpack output path (e.g. dist/)
      // outputPath: 'assets/images/',
      // publicPath: 'assets/images/',
    },
  },
  {
    test: /\.source\.svg$/u,
    type: 'asset/source',
  },
];

const FONTS__RULE_TEST_REGEX = /\.(woff|woff2|eot|ttf|otf)$/u;

const FONTS__RULE__WEBPACK_CONFIG_FRAGMENT: RuleSetRule = {
  test: FONTS__RULE_TEST_REGEX,
  type: 'asset/resource',
  generator: {
    // NOTE: same as the images rule: written to `<output.path>/assets/fonts/`,
    // loaded from `<output.publicPath>assets/fonts/`. `[ext]` already includes
    // the dot.
    filename: 'assets/fonts/[name].[contenthash:8][ext]',
    // NOTE: no {outputPath}/{publicPath} here — a {publicPath} REPLACES
    // {output.publicPath}, and a relative one resolves against the page's URL
    // (style-loader) or the stylesheet's (extracted CSS): fonts 404 on nested
    // routes and for Module Federation remotes, whose fonts live on their own
    // origin (CDN), not the host's.
  },
};

// NOTE: only stylesheets use fonts, and the server builds none
const SSR_SERVER_FONTS__RULE__WEBPACK_CONFIG_FRAGMENT: RuleSetRule = {
  test: FONTS__RULE_TEST_REGEX,
  use: resolveDependencyPath('null-loader'),
};

export {
  BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
  FONTS__RULE__WEBPACK_CONFIG_FRAGMENT,
  IMAGES__RULE__WEBPACK_CONFIG_FRAGMENTS,
  SSR_SERVER_BABEL_LOADER__RULE__WEBPACK_CONFIG_FRAGMENT,
  SSR_SERVER_FONTS__RULE__WEBPACK_CONFIG_FRAGMENT,
};
