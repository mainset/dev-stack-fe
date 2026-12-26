import { describe, expect, it } from '@mainset/cli/test';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const CONFIG_EXPORT_BY_NAME = {
  eslint: 'eslintMainsetConfig',
  stylelint: 'mainsetStylelintConfig',
  prettier: 'mainsetPrettierConfig',
  'lint-staged': 'mainsetLintStaged',
  commitlint: 'mainsetCommitlintConfig',
};

describe('exports of the package', () => {
  it.each(Object.entries(CONFIG_EXPORT_BY_NAME))(
    '%s: the same config as %s and as the default export',
    async (name, exportName) => {
      const configModule = await import(
        /* @vite-ignore */ `@mainset/dev-stack-fe/${name}`
      );

      expect(configModule[exportName]).toBeTruthy();
      expect(configModule.default).toBe(configModule[exportName]);
    },
  );

  it('lead to files that exist', () => {
    const packageJsonPath = fileURLToPath(
      new URL('../../package.json', import.meta.url),
    );
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));

    for (const target of Object.values(packageJson.exports)) {
      expect(fs.existsSync(new URL(`../../${target}`, import.meta.url))).toBe(
        true,
      );
    }
  });
});
