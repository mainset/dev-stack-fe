import { NODE_ENV } from '@mainset/cli/runtime';
import CssMinimizerPlugin from 'css-minimizer-webpack-plugin';
import MiniCssExtractPlugin from 'mini-css-extract-plugin';
import TerserPlugin from 'terser-webpack-plugin';
import type { Configuration } from 'webpack';

import { createWebappCssRule } from './module-rules/index.mjs';

// The CSS of a chunk loaded later goes at the end of <body>, not of <head>:
// after every stylesheet the page already has, wherever it is. An SSR page
// with critical CSS links its whole stylesheets at the end of <body>
// (inlineCriticalCss, ../../module-federation/ssr-head). Appended to <head>, a
// chunk's CSS would come before them, and lose to their rules of the same
// specificity, which it beats everywhere else.
// NOTE: mini-css-extract-plugin writes it into the browser's runtime as it is
// (toString()), and nothing compiles it: only syntax of the oldest browsers, not
// an arrow function, and nothing from this module's scope.
function insertAfterEveryStylesheet(linkTag: HTMLLinkElement) {
  (document.body || document.head).appendChild(linkTag);
}

const PROD__WEBPACK_CONFIG_FRAGMENT: Configuration = {
  mode: 'production',
  output: {
    // - [contenthash] is of the file itself: it keeps its name, and its place in
    //   the browser's cache, until its own content changes.
    // - [chunkhash] is of a chunk's JS and CSS together: a change in one renamed
    //   the other too. [hash] is of the whole build.
    filename: 'js/[name].[contenthash:8].min.js',
    chunkFilename: 'js/[id].[contenthash:8].min.js',
  },
  optimization: {
    // NOTE: a list of its own replaces webpack's defaults, CSS included —
    // without CssMinimizerPlugin the `.min.css` files were left as written
    // (a shell's whole @mainset/ui-core, 237 KB, render-blocking).
    minimizer: [new TerserPlugin(), new CssMinimizerPlugin()],
    // https://webpack.js.org/plugins/split-chunks-plugin/#split-chunks-example-2
    splitChunks: {
      cacheGroups: {
        commons: {
          test: /[\\/]node_modules[\\/]/u,
          name: 'vendors',
          // NOTE: initial chunks only — the packages a page needs to start.
          // With 'all' and a fixed {name}, every package from node_modules,
          // including those only reached through a dynamic import(), lands in
          // this ONE chunk, which the entry loads up front: a lazy
          // `import('posthog-js')` was downloaded and run on every page before
          // its first paint. In a Module Federation remote it also packed the
          // fallback copies of the shared deps (react-dom, react-router, …)
          // next to the packages its exposed modules do load, so every host
          // downloaded a second React it never runs.
          // Lazily loaded packages are left to webpack's default async
          // splitting ({defaultVendors}): chunks of their own, fetched by the
          // import() that needs them.
          chunks: 'initial',
        },
      },
    },
  },
  module: { rules: [createWebappCssRule(NODE_ENV.PRODUCTION)] },
  plugins: [
    new MiniCssExtractPlugin({
      filename: 'css/[name].[contenthash:8].min.css',
      chunkFilename: 'css/[id].[contenthash:8].min.css',
      insert: insertAfterEveryStylesheet,
    }),
  ],
};

export { PROD__WEBPACK_CONFIG_FRAGMENT };
