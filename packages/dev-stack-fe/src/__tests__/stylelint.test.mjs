import { describe, expect, it } from '@mainset/cli/test';
import stylelint from 'stylelint';

import { mainsetStylelintConfig } from '../stylelint.config.mjs';

const lint = async (code) => {
  const { results } = await stylelint.lint({
    code,
    config: mainsetStylelintConfig,
  });

  return results[0].warnings.map(({ rule }) => rule);
};

describe('Stylelint config', () => {
  it.each(['currentcolor', 'inherit', 'transparent', 'var(--text)'])(
    'accepts %s as a color',
    async (value) => {
      expect(await lint(`a {\n  color: ${value};\n}\n`)).toEqual([]);
    },
  );

  it('wants every other color in a variable', async () => {
    expect(await lint('a {\n  color: #fff;\n}\n')).toEqual([
      'scale-unlimited/declaration-strict-value',
    ]);
  });
});
