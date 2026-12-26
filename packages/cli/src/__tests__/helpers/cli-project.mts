// Small projects on disk, and the built CLI run in them as a person would.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const CLI_PACKAGE_PATH = fileURLToPath(new URL('../../../', import.meta.url));
const CLI_ENTRY_PATH = path.join(CLI_PACKAGE_PATH, 'dist/esm/mainset-cli.mjs');

/** Set by the package manager that runs a command: its name and version. */
const PACKAGE_MANAGER_ENV = 'npm_config_user_agent';

const projects: string[] = [];

function writeFiles(projectPath: string, files: Record<string, string>) {
  for (const [filePath, content] of Object.entries(files)) {
    const absolutePath = path.join(projectPath, filePath);

    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content);
  }
}

/** A new project holding {files}. Its path has a space: people's folders do. */
function createProject(files: Record<string, string> = {}) {
  // NOTE: the real path: on macOS the temporary folder is behind a link
  const projectPath = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'ms cli project-')),
  );
  projects.push(projectPath);

  writeFiles(projectPath, {
    'package.json': '{ "type": "module" }',
    ...files,
  });

  return projectPath;
}

/** Links packages into the project's {node_modules}: {name: folder}. */
function linkPackages(
  projectPath: string,
  packagePathByName: Record<string, string>,
) {
  for (const [name, packagePath] of Object.entries(packagePathByName)) {
    const linkPath = path.join(projectPath, 'node_modules', name);

    fs.mkdirSync(path.dirname(linkPath), { recursive: true });
    fs.symlinkSync(packagePath, linkPath, 'junction');
  }
}

function removeProjects() {
  for (const projectPath of projects.splice(0)) {
    fs.rmSync(projectPath, { recursive: true, force: true });
  }
}

/**
 * A package whose command only writes what it was called with into
 * {<cwd>/calls.jsonl}, and exits with {exitCode}.
 */
const createFakeTool = (
  packagePath: string,
  {
    name,
    binName,
    exitCode = 0,
  }: { name: string; binName: string; exitCode?: number },
) => ({
  [`${packagePath}/package.json`]: JSON.stringify({
    name,
    version: '1.0.0',
    bin: { [binName]: './bin/tool.js' },
  }),
  [`${packagePath}/bin/tool.js`]: [
    `const fs = require('fs');`,
    `const { MS_CLI__WEBPACK_SERVE_MODE, MS_CLI__RSLIB_BUNDLESS_MODE } = process.env;`,
    `fs.appendFileSync('calls.jsonl', JSON.stringify({ tool: ${JSON.stringify(binName)}, args: process.argv.slice(2), env: { MS_CLI__WEBPACK_SERVE_MODE, MS_CLI__RSLIB_BUNDLESS_MODE } }) + '\\n');`,
    // NOTE: a watch runs until it is stopped, as the real tools' do
    `if (process.argv.includes('--watch')) setInterval(() => {}, 1000);`,
    `else process.exit(${exitCode});`,
  ].join('\n'),
});

interface FakeToolCall {
  tool: string;
  args: string[];
  env: Record<string, string>;
}

function readFakeToolCalls(projectPath: string): FakeToolCall[] {
  const callsPath = path.join(projectPath, 'calls.jsonl');

  return fs.existsSync(callsPath)
    ? fs
        .readFileSync(callsPath, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : [];
}

/** The calls of the fake tools, once there are {count}: they may still start. */
async function waitForFakeToolCalls(
  projectPath: string,
  count: number,
  attempts = 100,
): Promise<FakeToolCall[]> {
  const calls = readFakeToolCalls(projectPath);

  if (calls.length >= count || attempts === 0) {
    return calls;
  }

  await setTimeout(100);

  return waitForFakeToolCalls(projectPath, count, attempts - 1);
}

function spawnNode(
  cwd: string,
  args: string[],
  env: Record<string, string | undefined> = {},
) {
  // NOTE: not this test run's own kind, its {NODE_ENV}, nor the package manager
  // that started it
  const childEnv: Record<string, string | undefined> = {
    ...process.env,
    NO_COLOR: '1',
    MS_CLI__TEST_KIND: undefined,
    NODE_ENV: undefined,
    [PACKAGE_MANAGER_ENV]: undefined,
    ...env,
  };

  return spawn(process.execPath, args, {
    cwd,
    env: childEnv as NodeJS.ProcessEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForExit(child: ReturnType<typeof spawnNode>) {
  const [status, stdout, stderr] = await Promise.all([
    new Promise<number | null>((resolve) => {
      child.on('close', resolve);
    }),
    text(child.stdout),
    text(child.stderr),
  ]);

  return { status, output: `${stdout}${stderr}` };
}

/** Resolves once {child} has printed {expectedOutput}, and fails if it ends before. */
const waitForOutput = (
  child: ReturnType<typeof spawnNode>,
  expectedOutput: string,
) =>
  new Promise<void>((resolve, reject) => {
    let output = '';

    child.stdout.on('data', (chunk) => {
      output += chunk;

      if (output.includes(expectedOutput)) {
        resolve();
      }
    });
    child.on('close', () => {
      reject(new Error(`It ended without "${expectedOutput}": ${output}`));
    });
  });

/** Runs `ms-cli <args>` in {cwd} to its end. */
const runCLI = (
  cwd: string,
  args: string[],
  env?: Record<string, string | undefined>,
) => waitForExit(spawnNode(cwd, [CLI_ENTRY_PATH, ...args], env));

/** Starts `ms-cli <args>` in {cwd}: a server, stopped by the caller. */
const startCLI = (
  cwd: string,
  args: string[],
  env?: Record<string, string | undefined>,
) => spawnNode(cwd, [CLI_ENTRY_PATH, ...args], env);

/** A port nothing listens on. */
const getFreePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = net.createServer();

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;

      server.close(() => resolve(port));
    });
  });

/** The answer of a server that may still be starting. */
async function fetchOnceUp(url: string, attempts = 100): Promise<Response> {
  try {
    return await fetch(url);
  } catch (error) {
    if (attempts === 0) {
      throw error;
    }

    await setTimeout(100);

    return fetchOnceUp(url, attempts - 1);
  }
}

export {
  CLI_ENTRY_PATH,
  CLI_PACKAGE_PATH,
  createFakeTool,
  createProject,
  fetchOnceUp,
  getFreePort,
  linkPackages,
  PACKAGE_MANAGER_ENV,
  readFakeToolCalls,
  removeProjects,
  runCLI,
  spawnNode,
  startCLI,
  waitForExit,
  waitForFakeToolCalls,
  waitForOutput,
  writeFiles,
};
