// `ms-cli test` as a project runs it, on small projects made for each test.
// They run the built CLI: `pnpm build` comes first.
import { afterAll, describe, expect, it } from '@mainset/cli/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const CLI_PACKAGE_PATH = fileURLToPath(new URL('../../../', import.meta.url));
const CLI_ENTRY_PATH = path.join(CLI_PACKAGE_PATH, 'dist/esm/mainset-cli.mjs');

// NOTE: each run starts a CLI, which starts Vitest
const RUN__TIMEOUT_MS = 60_000;

const PASSING = `import { expect, it } from '@mainset/cli/test';\nit('passes', () => expect(1).toBe(1));`;
const FAILING = PASSING.replace('toBe(1)', 'toBe(2)');

const projects: string[] = [];

/** Runs `ms-cli test` in a new project holding {files}. */
async function runTestCommand(
  files: Record<string, string>,
  args: string[] = [],
) {
  // NOTE: the real path: on macOS the temporary folder is behind a link
  const projectPath = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'ms-cli-test-')),
  );
  projects.push(projectPath);

  for (const [filePath, content] of Object.entries({
    'package.json': '{ "type": "module" }',
    // The repository's root: no config is looked for above it
    'pnpm-workspace.yaml': 'packages: []',
    ...files,
  })) {
    const absolutePath = path.join(projectPath, filePath);

    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }

  // As `pnpm install @mainset/cli` does
  fs.mkdirSync(path.join(projectPath, 'node_modules/@mainset'), {
    recursive: true,
  });
  fs.symlinkSync(
    CLI_PACKAGE_PATH,
    path.join(projectPath, 'node_modules/@mainset/cli'),
    'junction',
  );

  // NOTE: not this run's own kind, nor its {NODE_ENV}
  const env: Record<string, string | undefined> = {
    ...process.env,
    NO_COLOR: '1',
  };
  delete env.MS_CLI__TEST_KIND;
  delete env.NODE_ENV;

  const child = spawn(process.execPath, [CLI_ENTRY_PATH, 'test', ...args], {
    cwd: projectPath,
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

  return { projectPath, status, output: `${stdout}${stderr}` };
}

afterAll(() => {
  for (const projectPath of projects) {
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
});

// NOTE: each test waits for processes of its own, so they wait together
describe.concurrent('ms-cli test', { timeout: RUN__TIMEOUT_MS }, () => {
  it('passes with passing tests, and fails with a failing one', async () => {
    expect(
      await runTestCommand({ 'src/__tests__/a.test.ts': PASSING }),
    ).toMatchObject({ status: 0 });
    expect(
      await runTestCommand({ 'src/__tests__/a.test.ts': FAILING }),
    ).toMatchObject({ status: 1 });
  });

  it('passes in a project without tests, and says so', async () => {
    const { status, output } = await runTestCommand({});

    expect(status).toBe(0);
    expect(output).toContain('No tests in');
  });

  it('runs the kind the folder says', async () => {
    const files = {
      'src/__tests__/a.test.ts': PASSING,
      'src/__tests__/integration/b.test.ts': FAILING,
    };

    const runs = await Promise.all([
      runTestCommand(files, ['--exec', 'unit']),
      runTestCommand(files, ['--exec', 'integration']),
      runTestCommand(files),
    ]);

    expect(runs.map(({ status }) => status)).toEqual([0, 1, 1]);
  });

  it('refuses an unknown kind', async () => {
    const { status, output } = await runTestCommand({}, ['--exec', 'nope']);

    expect(status).toBe(1);
    expect(output).toContain('Valid types: unit, integration, e2e');
  });

  it('gives file filters and options to the runner', async () => {
    const files = {
      'src/__tests__/a.test.ts': PASSING,
      'src/__tests__/b.test.ts': FAILING,
    };

    const runs = await Promise.all([
      runTestCommand(files, ['a.test']),
      runTestCommand(files, ['-t', 'no such test']),
      runTestCommand(files),
    ]);

    expect(runs.map(({ status }) => status)).toEqual([0, 0, 1]);
  });

  it("tests a package with its repository's config", async () => {
    const { status, output } = await runTestCommand({
      'vitest.config.mjs': `throw new Error('the config was read');`,
      'src/__tests__/a.test.ts': PASSING,
    });

    expect(status).toBe(1);
    expect(output).toContain('the config was read');
  });

  it('reports the files no test loads too', async () => {
    const { projectPath, status } = await runTestCommand(
      {
        'src/untested.ts': 'export const untested = () => 1;',
        'src/__tests__/a.test.ts': PASSING,
      },
      ['--coverage'],
    );

    expect(status).toBe(0);
    expect(
      fs.readFileSync(path.join(projectPath, 'coverage/index.html'), 'utf8'),
    ).toContain('untested.ts');
  });

  it('runs e2e folders with Playwright, only when asked', async () => {
    const files = {
      'e2e/a.e2e.ts': `import { expect, test } from '@mainset/cli/e2e';\ntest('fails', () => { expect(1).toBe(2); });`,
    };

    const [plainRun, e2eRun] = await Promise.all([
      runTestCommand(files),
      runTestCommand(files, ['--exec', 'e2e']),
    ]);

    expect(plainRun.status).toBe(0);
    expect(e2eRun.status).toBe(1);
    expect(e2eRun.output).toContain('1 failed');
  });
});
