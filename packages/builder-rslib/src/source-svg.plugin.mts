import type { RsbuildPlugin } from '@rslib/core';

const SOURCE_SVG__REGEX = /\.source\.svg$/u;

/**
 * `import icon from './icon.source.svg'` gives the SVG's markup, as its type
 * says and as in @mainset/bundler-webpack. Any other SVG is a file: its URL.
 */
const pluginSourceSvg = (): RsbuildPlugin => ({
  name: 'mainset:source-svg',
  setup(api) {
    api.modifyBundlerChain((chain, { CHAIN_ID }) => {
      chain.module.rule(CHAIN_ID.RULE.SVG).exclude.add(SOURCE_SVG__REGEX);
      chain.module
        .rule('source-svg')
        .test(SOURCE_SVG__REGEX)
        .type('asset/source');
    });
  },
});

export { pluginSourceSvg };
