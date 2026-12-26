// `ms-cli test` as a project runs it, on small projects made for each test.
// They run the built CLI: `pnpm build` comes first.
import { afterAll, describe, expect, it } from '@mainset/cli/test';
import fs from 'node:fs';
import path from 'node:path';

import {
  CLI_PACKAGE_PATH,
  createProject,
  linkPackages,
  removeProjects,
  runCLI,
} from '../helpers/cli-project.mjs';

// NOTE: each run starts a CLI, which starts Vitest
const RUN__TIMEOUT_MS = 60_000;

const PASSING = `import { expect, it } from '@mainset/cli/test';\nit('passes', () => expect(1).toBe(1));`;
const FAILING = PASSING.replace('toBe(1)', 'toBe(2)');

/** Runs `ms-cli test` in a new project holding {files}. */
async function runTestCommand(
  files: Record<string, string>,
  args: string[] = [],
) {
  const projectPath = createProject({
    // The repository's root: no config is looked for above it
    'pnpm-workspace.yaml': 'packages: []',
    ...files,
  });

  // As `pnpm install @mainset/cli` does
  linkPackages(projectPath, { '@mainset/cli': CLI_PACKAGE_PATH });

  return { projectPath, ...(await runCLI(projectPath, ['test', ...args])) };
}

afterAll(removeProjects);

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
    expect(output).toContain('Allowed choices are unit, integration, e2e');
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
