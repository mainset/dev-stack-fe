import { describe, expect, it } from '@mainset/cli/test';
import { ESLint } from 'eslint';

import { createEslintConfig, eslintMainsetConfig } from '../eslint/index.mjs';

const lint = async (config, filePath, code) => {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: config,
  });
  const [result] = await eslint.lintText(code, { filePath });

  return result.messages.map(({ ruleId, message }) => ruleId ?? message);
};

const DOM_CODE = 'document.title = "";\n'.replaceAll('"', "'");
const JSX_CODE = 'export const list = [<a>1</a>];\n';

describe('ESLint config', () => {
  it('is for React in a browser, unless told otherwise', async () => {
    expect(await lint(eslintMainsetConfig, 'code.mjs', DOM_CODE)).toEqual([]);
    expect(await lint(eslintMainsetConfig, 'code.jsx', JSX_CODE)).toContain(
      'react/jsx-key',
    );
  });

  it('has no DOM on Node', async () => {
    const config = createEslintConfig({ env: 'node' });

    expect(await lint(config, 'code.mjs', DOM_CODE)).toEqual(['no-undef']);
    expect(
      await lint(
        createEslintConfig({ env: 'universal' }),
        'code.mjs',
        DOM_CODE,
      ),
    ).toEqual([]);
  });

  it('asks for `Object.hasOwn` only where it exists', async () => {
    const code =
      'export const isOwn = (a) => Object.prototype.hasOwnProperty.call(a, 1);\n';

    expect(await lint(eslintMainsetConfig, 'code.mjs', code)).toEqual([]);
    expect(
      await lint(createEslintConfig({ env: 'node' }), 'code.mjs', code),
    ).toEqual(['prefer-object-has-own']);
  });

  it('needs no `React` in a file with JSX', async () => {
    const code = 'export const link = <a href="/">Home</a>;\n';

    expect(await lint(eslintMainsetConfig, 'code.jsx', code)).toEqual([]);
    expect(
      await lint(
        eslintMainsetConfig,
        'code.jsx',
        `import React from 'react';\n\n${code}`,
      ),
    ).toEqual([]);
  });

  it('keeps the rules of React to code: they crash on JSON5', async () => {
    const config = [
      ...eslintMainsetConfig,
      { rules: { 'react/prop-types': 'off' } },
    ];

    expect(await lint(config, 'data.json5', '{ a: 1 }\n')).toEqual([]);
  });

  it('leaves the rules of React out', async () => {
    const config = createEslintConfig({ react: false });

    expect(await lint(config, 'code.jsx', JSX_CODE)).toEqual([]);
  });

  it('reads a {*.cjs} file as CommonJS', async () => {
    const code = "module.exports = require('node:path');\n";

    expect(await lint(eslintMainsetConfig, 'code.cjs', code)).toEqual([]);
    expect(await lint(eslintMainsetConfig, 'code.mjs', code)).not.toEqual([]);
  });

  it('names the envs when it gets another one', () => {
    expect(() => createEslintConfig({ env: 'deno' })).toThrow(
      'unknown env "deno", expected one of: browser, node, universal',
    );
  });
});
