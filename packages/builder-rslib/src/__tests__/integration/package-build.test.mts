// Small packages built as a project does it, with the real Rslib. They are
// outside this repository, so nothing here is found by accident.
// They run the built packages: `pnpm run build:packages` comes first.
import { afterAll, describe, expect, it } from '@mainset/cli/test';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const RUN__TIMEOUT_MS = 60_000;

const PACKAGES_PATH = fileURLToPath(new URL('../../../../', import.meta.url));
const CLI_ENTRY_PATH = path.join(PACKAGES_PATH, 'cli/dist/esm/mainset-cli.mjs');

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';

const PACKAGE_FILES = {
  'package.json': '{ "name": "small-lib", "type": "module" }',
  'tsconfig.build-type.json': JSON.stringify({
    extends: '@mainset/dev-stack-fe/tsconfig--type-only',
    compilerOptions: { types: ['@mainset/builder-rslib/global-types'] },
    include: ['src'],
  }),
  'src/index.ts': `
    import icon from './icon.source.svg';
    import logo from './logo.svg';

    export const all = (options?: { size?: number }) => [icon, logo, options?.size ?? 1];`,
  'src/icon.source.svg': SVG,
  'src/logo.svg': SVG,
};

const projects: string[] = [];

/** Builds a package holding {files}. Returns its `dist`. */
async function buildPackage(files: Record<string, string>, args: string[]) {
  const projectPath = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'builder rslib package-')),
  );
  projects.push(projectPath);

  for (const [filePath, content] of Object.entries(files)) {
    const absolutePath = path.join(projectPath, filePath);

    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }

  fs.mkdirSync(path.join(projectPath, 'node_modules/@mainset'), {
    recursive: true,
  });
  ['cli', 'builder-rslib', 'dev-stack-fe'].forEach((packageName) => {
    fs.symlinkSync(
      path.join(PACKAGES_PATH, packageName),
      path.join(projectPath, 'node_modules/@mainset', packageName),
      'junction',
    );
  });

  await promisify(execFile)(
    process.execPath,
    [CLI_ENTRY_PATH, 'node-sourcer', '--exec', 'build', ...args],
    {
      cwd: projectPath,
      env: { ...process.env, NODE_ENV: 'production', NODE_PATH: undefined },
    },
  );

  const distPath = path.join(projectPath, 'dist');

  return {
    files: fs
      .readdirSync(distPath, { recursive: true, encoding: 'utf8' })
      .map((filePath) => filePath.replaceAll('\\', '/')),
    read: (filePath: string) =>
      fs.readFileSync(path.join(distPath, filePath), 'utf8'),
  };
}

afterAll(() => {
  projects.forEach((projectPath) => {
    fs.rmSync(projectPath, { recursive: true, force: true });
  });
});

describe.concurrent('a package', { timeout: RUN__TIMEOUT_MS }, () => {
  it('bundles from index.ts, with the markup of a source SVG and the URL of another', async () => {
    const { files, read } = await buildPackage(PACKAGE_FILES, [
      ...['--target', 'web'],
    ]);

    expect(files).toEqual(
      expect.arrayContaining([
        'esm/index.mjs',
        'cjs/index.cjs',
        'types/index.d.ts',
        'esm/static/svg/logo.svg',
      ]),
    );
    expect(files).not.toContain('esm/static/svg/icon.source.svg');
    expect(read('esm/index.mjs')).toContain('<path d=');
    // NOTE: no `.browserslistrc`: the syntax stays as it is written
    expect(read('esm/index.mjs')).toContain('options?.size ?? 1');
  });

  it('is built for the browsers of its `.browserslistrc`', async () => {
    const { read } = await buildPackage(
      { ...PACKAGE_FILES, '.browserslistrc': 'chrome >= 70' },
      ['--target', 'web'],
    );

    expect(read('esm/index.mjs')).not.toMatch(/\?\.|\?\?/u);
  });

  it('ships the formats and the files its config names', async () => {
    const { files } = await buildPackage(
      {
        ...PACKAGE_FILES,
        'src/template.txt': 'not for npm',
        'src/__tests__/index.test.ts': `import '../index';`,
        'rslib.config.mts': `
          import { generateWebPackageRslibConfig } from '@mainset/builder-rslib';

          export default generateWebPackageRslibConfig({}, { formats: ['esm'], exclude: ['**/*.txt'] });`,
      },
      ['--target', 'web', '--bundless'],
    );
    const scripts = files.filter((filePath) => /\.[cm]?js$/u.test(filePath));

    expect(scripts.sort()).toEqual([
      'esm/icon.source.mjs',
      'esm/index.mjs',
      'esm/logo.mjs',
    ]);
  });

  it('keeps the folders of src, the same for scripts and types', async () => {
    const { files } = await buildPackage(
      {
        'package.json': PACKAGE_FILES['package.json'],
        'tsconfig.build-type.json': PACKAGE_FILES['tsconfig.build-type.json'],
        'src/button/button.ts': 'export const button = 1;',
      },
      ['--bundless'],
    );

    expect(files).toEqual(
      expect.arrayContaining([
        'esm/button/button.mjs',
        'cjs/button/button.cjs',
        'types/button/button.d.ts',
      ]),
    );
  });

  it('gives each entry its styles', async () => {
    const { files } = await buildPackage(
      {
        ...PACKAGE_FILES,
        'src/index.ts': `import './index.scss';`,
        'src/index.scss': '.index { color: red }',
        'src/card.ts': `import './card.scss';`,
        'src/card.scss': '.card { color: blue }',
        'rslib.config.mts': `
          import { generateWebPackageRslibConfig } from '@mainset/builder-rslib';

          export default generateWebPackageRslibConfig(
            { source: { entry: { card: './src/card.ts' } } },
            { formats: ['esm'] },
          );`,
      },
      ['--target', 'web'],
    );

    expect(files).toEqual(
      expect.arrayContaining(['esm/css/main.css', 'esm/css/card.css']),
    );
  });

  it('names the classes of CSS Modules after the package too', async () => {
    const [first, second] = await Promise.all(
      ['first-lib', 'second-lib'].map(async (name) => {
        const { read } = await buildPackage(
          {
            ...PACKAGE_FILES,
            'package.json': JSON.stringify({ name, type: 'module' }),
            // NOTE: in pieces: `ms-cli test` rewrites this import wherever it is
            // in the file, for Vitest
            'src/index.ts': [
              'import * as styles',
              `from './button.module.scss'; export const { button } = styles;`,
            ].join(' '),
            'src/button.module.scss': '.button { color: red }',
          },
          ['--target', 'web'],
        );

        return read('esm/css/main.css');
      }),
    );

    expect(first).toContain('.button-');
    expect(first).not.toBe(second);
  });
});
