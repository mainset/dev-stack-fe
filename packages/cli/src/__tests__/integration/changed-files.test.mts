// `ms-cli lint --changed` and `ms-cli test --changed` as a project runs them, on
// small Git repositories made for each test, with the real linters.
// They run the built CLI: `pnpm build` comes first.
import { afterAll, describe, expect, it } from '@mainset/cli/test';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const CLI_PACKAGE_PATH = fileURLToPath(new URL('../../../', import.meta.url));
const CLI_ENTRY_PATH = path.join(CLI_PACKAGE_PATH, 'dist/esm/mainset-cli.mjs');
const REPOSITORY_BIN_PATH = path.join(
  CLI_PACKAGE_PATH,
  '../../node_modules/.bin',
);

// NOTE: each run starts a CLI, which starts a linter or Vitest
const RUN__TIMEOUT_MS = 60_000;

const BAD_JS = 'undefinedFunction();\n';
const BAD_SCSS = '.a {}\n';
const passing = (name: string) =>
  `import { expect, it } from '@mainset/cli/test';\nimport '../${name}.ts';\nit('${name} passes', () => expect(1).toBe(1));\n`;

const PROJECT_FILES = {
  '.gitignore': 'node_modules\nignored.js\n',
  'package.json': '{ "type": "module" }\n',
  'pnpm-workspace.yaml': 'packages: []\n',
  'pnpm-lock.yaml': '\n',
  'eslint.config.mjs': `export default [{ ignores: ['generated/**'] }, { rules: { 'no-undef': 'error' } }];\n`,
  'stylelint.config.mjs': `export default { rules: { 'block-no-empty': true } };\n`,
  // Problems from before: only a run on everything reports them
  'old/bad.js': BAD_JS,
  'old/bad.scss': BAD_SCSS,
  'src/good.js': 'export const good = 1;\n',
};

const projects: string[] = [];

function writeFiles(projectPath: string, files: Record<string, string>) {
  for (const [filePath, content] of Object.entries(files)) {
    const absolutePath = path.join(projectPath, filePath);

    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }
}

function git(projectPath: string, ...args: string[]) {
  execFileSync(
    'git',
    [
      ...['-c', 'user.name=test', '-c', 'user.email=test@example.test'],
      ...['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'],
      ...args,
    ],
    { cwd: projectPath, stdio: 'pipe' },
  );
}

function commit(projectPath: string, files: Record<string, string> = {}) {
  writeFiles(projectPath, files);
  git(projectPath, 'add', '--all');
  git(projectPath, 'commit', '--quiet', '--message', 'change');
}

/** A repository with {files} on `main`, and a branch on top of it. */
function createProject(files: Record<string, string> = {}) {
  // NOTE: the real path: on macOS the temporary folder is behind a link
  const projectPath = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'ms-cli-changed-')),
  );
  projects.push(projectPath);

  git(projectPath, 'init', '--quiet', '--initial-branch', 'main');
  commit(projectPath, { ...PROJECT_FILES, ...files });
  git(projectPath, 'switch', '--quiet', '--create', 'branch');

  // As `pnpm install` does
  fs.mkdirSync(path.join(projectPath, 'node_modules/@mainset'), {
    recursive: true,
  });
  fs.symlinkSync(
    CLI_PACKAGE_PATH,
    path.join(projectPath, 'node_modules/@mainset/cli'),
    'junction',
  );
  fs.symlinkSync(
    REPOSITORY_BIN_PATH,
    path.join(projectPath, 'node_modules/.bin'),
    'junction',
  );

  return projectPath;
}

async function runCLI(cwd: string, ...args: string[]) {
  // NOTE: not this run's own kind, nor its {NODE_ENV}
  const env: Record<string, string | undefined> = {
    ...process.env,
    NO_COLOR: '1',
  };
  delete env.MS_CLI__TEST_KIND;
  delete env.NODE_ENV;

  const child = spawn(process.execPath, [CLI_ENTRY_PATH, ...args], {
    cwd,
    env: env as NodeJS.ProcessEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const [status, stdout, stderr] = await Promise.all([
    new Promise<number | null>((resolve) => {
      child.on('close', resolve);
    }),
    text(child.stdout),
    text(child.stderr),
  ]);

  return { status, output: `${stdout}${stderr}` };
}

afterAll(() => {
  for (const projectPath of projects) {
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});

// NOTE: each test waits for processes of its own, so they wait together
describe.concurrent(
  'ms-cli lint --changed',
  { timeout: RUN__TIMEOUT_MS },
  () => {
    it('lints the files the branch changed, and no other', async () => {
      const projectPath = createProject();
      commit(projectPath, {
        'src/good.js': 'export const good = 2;\n',
        'src/with space & sign.js': 'export const good = 3;\n',
        'src/a.scss': '.a { color: red; }\n',
      });

      expect(await runCLI(projectPath, 'lint')).toMatchObject({ status: 1 });

      const { status, output } = await runCLI(
        projectPath,
        'lint',
        '--changed',
        'main',
      );

      expect(output).toContain('2 changed files with ESLint');
      expect(output).toContain('1 changed file with Stylelint');
      expect(status).toBe(0);
    });

    it('reports the problems of the changed files, from both linters', async () => {
      const projectPath = createProject();
      commit(projectPath, { 'src/new.js': BAD_JS, 'src/new.scss': BAD_SCSS });

      const { status, output } = await runCLI(
        projectPath,
        'lint',
        '--changed',
        'main',
      );

      expect(status).toBe(1);
      expect(output).toContain('new.js');
      expect(output).toContain('new.scss');
      expect(output).not.toContain('bad.');
    });

    it("lints what isn't committed yet, new files too", async () => {
      const projectPath = createProject();
      writeFiles(projectPath, { 'src/new.js': BAD_JS, 'ignored.js': BAD_JS });

      const { status, output } = await runCLI(projectPath, 'lint', '--changed');

      expect(status).toBe(1);
      expect(output).toContain('1 changed file with ESLint');
      expect(output).toContain('No changed SCSS files');
    });

    it('passes when only ignored, deleted and other files changed', async () => {
      const projectPath = createProject();
      git(projectPath, 'rm', '--quiet', 'src/good.js');
      commit(projectPath, { 'README.md': 'x', 'generated/a.js': BAD_JS });

      expect(
        await runCLI(projectPath, 'lint', '--changed', 'main'),
      ).toMatchObject({ status: 0 });
    });

    it.each(['eslint.config.mjs', 'pnpm-lock.yaml', 'package.json'])(
      'lints everything after a change in %s',
      async (fileName) => {
        const projectPath = createProject();
        fs.appendFileSync(path.join(projectPath, fileName), '\n');
        commit(projectPath);

        const { status, output } = await runCLI(
          projectPath,
          'lint',
          '--changed',
          'main',
        );

        expect(status).toBe(1);
        expect(output).toContain('Linting everything');
      },
    );

    it("lints a package's own files when run in it", async () => {
      const projectPath = createProject({
        'packages/a/index.js': 'export const a = 1;\n',
      });
      commit(projectPath, {
        'packages/a/index.js': 'export const a = 2;\n',
        'src/new.js': BAD_JS,
      });
      const packagePath = path.join(projectPath, 'packages/a');
      fs.symlinkSync(
        path.join(projectPath, 'node_modules'),
        path.join(packagePath, 'node_modules'),
        'junction',
      );

      const { status, output } = await runCLI(
        packagePath,
        'lint',
        '--changed',
        'main',
      );

      expect(output).toContain('1 changed file with ESLint');
      expect(status).toBe(0);
    });

    it("fails on a base Git doesn't know", async () => {
      const { status, output } = await runCLI(
        createProject(),
        'lint',
        '--changed',
        'origin/nope',
      );

      expect(status).toBe(1);
      expect(output).toContain('Git doesn\'t know "origin/nope"');
    });
  },
);

describe.concurrent(
  'ms-cli test --changed',
  { timeout: RUN__TIMEOUT_MS },
  () => {
    const files = {
      'src/a.ts': 'export const a = 1;\n',
      'src/b.ts': 'export const b = 1;\n',
      'src/__tests__/a.test.ts': passing('a'),
      'src/__tests__/b.test.ts': passing('b'),
    };

    it('runs the tests that import a changed file', async () => {
      const projectPath = createProject(files);
      commit(projectPath, { 'src/a.ts': 'export const a = 2;\n' });

      const { status, output } = await runCLI(
        projectPath,
        'test',
        '--changed',
        'main',
      );

      expect(status).toBe(0);
      expect(output).toMatch(/Test Files +1 passed \(1\)/u);
    });

    it('runs every test after a change of the lockfile', async () => {
      const projectPath = createProject(files);
      commit(projectPath, { 'pnpm-lock.yaml': 'changed: true\n' });

      const { output } = await runCLI(projectPath, 'test', '--changed', 'main');

      expect(output).toMatch(/Test Files +2 passed \(2\)/u);
    });

    it('runs the tests that still import a deleted file', async () => {
      const projectPath = createProject(files);
      git(projectPath, 'rm', '--quiet', 'src/a.ts');
      commit(projectPath);

      expect(
        await runCLI(projectPath, 'test', '--changed', 'main'),
      ).toMatchObject({ status: 1 });
    });

    it('passes with nothing to test, and fails on an unknown base', async () => {
      const projectPath = createProject(files);
      commit(projectPath, { 'README.md': 'x' });

      const runs = await Promise.all([
        runCLI(projectPath, 'test', '--changed', 'main'),
        runCLI(projectPath, 'test', '--changed', 'origin/nope'),
        runCLI(projectPath, 'test', '--exec', 'e2e', '--changed', 'main'),
      ]);

      expect(runs.map(({ status }) => status)).toEqual([0, 1, 1]);
    });
  },
);
