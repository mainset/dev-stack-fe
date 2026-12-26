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

  it('builds only the formats asked for', () => {
    const generate = initRslibConfigGenerator({
      lib: [{ format: 'esm' }, { format: 'cjs' }],
    });

    expect(generate().lib).toHaveLength(2);
    expect(generate({}, { formats: ['esm'] }).lib).toEqual([{ format: 'esm' }]);
  });

  it('leaves out the excluded files, and keeps the rest of the list', () => {
    const entry = generateConfig({}, { exclude: ['**/*.html'] }).source?.entry;

    expect(entry).toEqual({
      index: [
        'src/**/*',
        '!src/**/__tests__/**',
        expect.stringMatching(/^!.*\/src\/\*\*\/\*\.html$/u),
      ],
    });
  });

  it("takes the extension's browsers instead of the preset's", () => {
    const generate = initRslibConfigGenerator({
      lib: [],
      output: { overrideBrowserslist: ['chrome >= 88'] },
    });

    expect(generate().output?.overrideBrowserslist).toEqual(['chrome >= 88']);
    expect(
      generate({ output: { overrideBrowserslist: ['chrome >= 120'] } }).output
        ?.overrideBrowserslist,
    ).toEqual(['chrome >= 120']);
  });
});
