// `ms-cli init`: what it writes, and what of it reaches npm.
// They run the built CLI: `pnpm build` comes first.
import { afterAll, describe, expect, it } from '@mainset/cli/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import {
  CLI_PACKAGE_PATH,
  PACKAGE_MANAGER_ENV,
  createFakeTool,
  createProject,
  readFakeToolCalls,
  removeProjects,
  runCLI,
} from '../helpers/cli-project.mjs';

const RUN__TIMEOUT_MS = 60_000;

const REPOSITORY_PATH = path.join(CLI_PACKAGE_PATH, '../..');
const TEMPLATES_PATH = 'src/commands/init/templates';
const APP_TEMPLATE_PATH = path.join(
  CLI_PACKAGE_PATH,
  TEMPLATES_PATH,
  'application',
);
const EXAMPLE_APP_PATH = path.join(REPOSITORY_PATH, 'apps/example-react');

const readJson = (filePath: string) =>
  JSON.parse(fs.readFileSync(filePath, 'utf8'));

/** The files Git has in {folderPath}, or would after `git add`. */
const listFiles = (folderPath: string) =>
  execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard'],
    { cwd: folderPath, encoding: 'utf8' },
  )
    .split('\n')
    .filter(
      (filePath) => filePath && fs.existsSync(path.join(folderPath, filePath)),
    )
    .sort();

afterAll(removeProjects);

describe('the templates of ms-cli init', { timeout: RUN__TIMEOUT_MS }, () => {
  it('are all in the npm package', () => {
    // NOTE: npm never packs a {.gitignore}, and obeys the ones it finds
    const packed = JSON.parse(
      execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
        cwd: CLI_PACKAGE_PATH,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        // NOTE: on Windows {npm} is a {.cmd} file, which only a shell starts
        shell: process.platform === 'win32',
      }),
    );
    const packedFiles = Object.values<{ files: { path: string }[] }>(packed)
      .flatMap(({ files }) => files)
      .map((file) => file.path);

    expect(packedFiles).toEqual(
      expect.arrayContaining(
        listFiles(path.join(CLI_PACKAGE_PATH, TEMPLATES_PATH)).map(
          (filePath) => `${TEMPLATES_PATH}/${filePath}`,
        ),
      ),
    );
  });

  // NOTE: the example is built and tested here, the template is not: only as
  // long as they are the same does the template work
  it('create the app of apps/example-react', () => {
    const templateFiles = listFiles(APP_TEMPLATE_PATH);

    expect(templateFiles).toEqual(listFiles(EXAMPLE_APP_PATH));

    for (const filePath of templateFiles) {
      if (filePath !== 'package.json') {
        expect(
          fs.readFileSync(path.join(APP_TEMPLATE_PATH, filePath), 'utf8'),
        ).toBe(fs.readFileSync(path.join(EXAMPLE_APP_PATH, filePath), 'utf8'));
      }
    }
  });

  it('install what the app uses, in the versions of this repository', () => {
    const template = readJson(path.join(APP_TEMPLATE_PATH, 'package.json'));
    const bundler = readJson(
      path.join(REPOSITORY_PATH, 'packages/bundler-webpack/package.json'),
    );
    const example = readJson(path.join(EXAMPLE_APP_PATH, 'package.json'));

    // NOTE: without it, npm hides {vite} from Vitest, and `npm test` of a new app
    // fails (see {assertVitestFindsVite})
    expect(template.overrides).toEqual({
      'sass-embedded': bundler.dependencies['sass-embedded'],
    });

    // NOTE: up to the minor: before 1.0, `^0.7.0` takes any 0.7 and no 0.8
    const toMinor = (version: string) => version.replace(/\.\d+$/u, '');
    const mapMainsetVersions = (
      { devDependencies, ...packageJson }: typeof example,
      getVersion: (name: string, range: string) => string,
    ) => ({
      ...packageJson,
      devDependencies: Object.fromEntries(
        Object.entries<string>(devDependencies).map(([name, range]) => [
          name,
          name.startsWith('@mainset/')
            ? toMinor(getVersion(name, range))
            : range,
        ]),
      ),
    });

    expect(mapMainsetVersions(template, (_name, range) => range)).toEqual(
      mapMainsetVersions(
        example,
        (name) =>
          `^${readJson(path.join(REPOSITORY_PATH, name.replace('@mainset', 'packages'), 'package.json')).version}`,
      ),
    );
  });
});

describe('ms-cli init', { timeout: RUN__TIMEOUT_MS }, () => {
  it('creates an app, never over an existing folder', async () => {
    const projectPath = createProject();
    const { status } = await runCLI(projectPath, ['init', 'my-app']);

    expect(status).toBe(0);
    expect(
      fs.readdirSync(path.join(projectPath, 'my-app'), { recursive: true }),
    ).toEqual(expect.arrayContaining(['package.json', '.env.example']));

    expect(await runCLI(projectPath, ['init', 'my-app'])).toMatchObject({
      status: 1,
    });
  });

  it('adds the configuration files, with nobody there to answer', async () => {
    const projectPath = createProject();
    const { status, output } = await runCLI(projectPath, [
      ...['init', '--mode', 'config'],
    ]);

    expect(status).toBe(0);
    expect(output).toContain('npm install -D @mainset/dev-stack-fe');
    expect(fs.readdirSync(projectPath)).toEqual(
      expect.arrayContaining([
        '.gitignore',
        '.husky',
        'Dockerfile',
        'eslint.config.mjs',
      ]),
    );
    expect(fs.readdirSync(projectPath)).not.toContain('_gitignore');
    // NOTE: written here, so not hidden from Git here
    expect(
      fs.readFileSync(path.join(projectPath, '.gitignore'), 'utf8'),
    ).not.toContain('Dockerfile');
  });

  it.each([
    ['the lock file', { 'pnpm-lock.yaml': '' }, [], 'pnpm add -D @mainset'],
    [
      "a workspace's root",
      { 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': '' },
      [],
      'pnpm add -D -w @mainset',
    ],
    [
      'the option',
      { 'pnpm-lock.yaml': '' },
      ['--package-manager', 'yarn'],
      'yarn add -D @mainset',
    ],
  ])(
    'names the package manager of the project, by %s',
    async (_by, files, args, command) => {
      const { output } = await runCLI(createProject(files), [
        ...['init', '--mode', 'config', '--no-install'],
        ...args,
      ]);

      expect(output).toContain(command);
    },
  );

  it('names the package manager that runs it, in a new project', async () => {
    const { output } = await runCLI(
      createProject(),
      ['init', '--mode', 'config', '--no-install'],
      { [PACKAGE_MANAGER_ENV]: 'bun/1.3.0 npm/? node/v26.15.1' },
    );

    expect(output).toContain('bun add -D @mainset');
  });

  it('keeps the files of the project when asked', async () => {
    const projectPath = createProject({ 'eslint.config.mjs': '// mine' });
    const readConfig = () =>
      fs.readFileSync(path.join(projectPath, 'eslint.config.mjs'), 'utf8');

    const { output } = await runCLI(projectPath, [
      ...['init', '--mode', 'config', '--keep-existing'],
    ]);

    expect(output).toContain('Kept as they are: eslint.config.mjs');
    expect(readConfig()).toBe('// mine');
    expect(fs.existsSync(path.join(projectPath, 'Dockerfile'))).toBe(true);

    await runCLI(projectPath, ['init', '--mode', 'config']);

    expect(readConfig()).not.toBe('// mine');
  });

  it('says how to turn on the Git hooks, unless something does', async () => {
    const hint = 'npm pkg set scripts.prepare="husky || true"';
    const args = ['init', '--mode', 'config'];

    expect((await runCLI(createProject(), args)).output).toContain(hint);
    expect(
      (
        await runCLI(
          createProject({
            'package.json': JSON.stringify({ scripts: { prepare: 'husky' } }),
          }),
          args,
        )
      ).output,
    ).not.toContain(hint);
  });

  it("never writes over the project's instructions for AI agents", async () => {
    const projectPath = createProject({ 'AGENTS.md': '# Ours' });
    const readInstructions = (fileName: string) =>
      fs.readFileSync(path.join(projectPath, fileName), 'utf8');

    const { output } = await runCLI(projectPath, ['init', '--mode', 'config']);

    expect(output).toContain('Kept as they are: AGENTS.md');
    expect(readInstructions('AGENTS.md')).toBe('# Ours');
    expect(readInstructions('CLAUDE.md')).toBe('@AGENTS.md\n');
  });

  // NOTE: on Windows a command on the PATH is a {.cmd} file
  it.skipIf(process.platform === 'win32').each([0, 1])(
    'installs without asking, and exits as the package manager does: %d',
    async (exitCode) => {
      const projectPath = createProject(
        createFakeTool('fake-npm', { name: 'npm', binName: 'npm', exitCode }),
      );
      const binPath = path.join(projectPath, 'bin');

      fs.mkdirSync(binPath);
      fs.writeFileSync(
        path.join(binPath, 'npm'),
        `#!/bin/sh\nexec '${process.execPath}' '${projectPath}/fake-npm/bin/tool.js' "$@"\n`,
        { mode: 0o755 },
      );

      const { status, output } = await runCLI(
        projectPath,
        ['init', '--mode', 'config', '--yes', '--package-manager', 'npm'],
        { PATH: `${binPath}${path.delimiter}${process.env.PATH}` },
      );

      expect(readFakeToolCalls(projectPath)).toMatchObject([
        { args: expect.arrayContaining(['install', '-D', 'eslint']) },
      ]);
      expect(status).toBe(exitCode);
      expect(output.includes('installed successfully')).toBe(exitCode === 0);
    },
  );

  it('refuses a mode it does not have', async () => {
    const { status, output } = await runCLI(createProject(), [
      ...['init', 'my-lib', '--mode', 'package'],
    ]);

    expect(status).toBe(1);
    expect(output).toContain('Allowed choices are application, config');
  });
});
