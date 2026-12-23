import { describe, expect, it } from '@mainset/cli/test';

import { initRslibConfigGenerator } from '../utils.mjs';

const generateConfig = initRslibConfigGenerator({
  lib: [{ format: 'esm' }],
  source: { entry: { index: ['src/**/*', '!src/**/__tests__/**'] } },
});

describe('initRslibConfigGenerator', () => {
  it("keeps the preset's entry when the extension has none", () => {
    expect(generateConfig({ output: { minify: true } }).source?.entry).toEqual({
      index: ['src/**/*', '!src/**/__tests__/**'],
    });
  });

  it("replaces the preset's entry with the extension's, rather than add to it", () => {
    expect(
      generateConfig({ source: { entry: { index: ['src/only.mts'] } } }).source
        ?.entry,
    ).toEqual({ index: ['src/only.mts'] });
  });

  it('adds an entry of another name', () => {
    expect(
      generateConfig({ source: { entry: { extra: 'src/extra.mts' } } }).source
        ?.entry,
    ).toEqual({
      index: ['src/**/*', '!src/**/__tests__/**'],
      extra: 'src/extra.mts',
    });
  });
});
