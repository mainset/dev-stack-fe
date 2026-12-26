import { spawn, spawnSync } from 'child_process';

import { consoleColorize } from '../index.mjs';
import { processManager } from './process-manager.mjs';

function initProcessCatchErrorLogger(
  commandName: string,
  error: Error | unknown,
  commandParam?: string,
) {
  const commandParamLog = commandParam ? ` ${commandParam} ` : ' ';
  if (error instanceof Error) {
    // Log
    console.error(
      consoleColorize(
        'BRIGHT_RED',
        `[mainset cli][${commandName}]${commandParamLog}Failed:`,
      ),
      error.message,
    );

    // Exit
    process.exit(1);
  } else {
    // Log
    console.error(
      consoleColorize(
        'BRIGHT_RED',
        `[mainset cli][${commandName}]${commandParamLog}Failed with an unknown error:`,
      ),
      error,
    );

    // Exit
    process.exit(1);
  }
}

interface NodeScriptOptions {
  /** On top of this process's own environment. */
  env?: Record<string, string | undefined>;
  /** Options of Node itself, e.g. `--watch`. */
  nodeArgs?: string[];
}

// NOTE: Node runs the script itself: no shell and no {node_modules/.bin}
// launcher in between. The arguments (a path with a space, a glob) arrive as
// they are, a signal reaches the tool and not a shell around it, and Windows
// needs nothing special.
const getSpawnParams = (
  scriptPath: string,
  args: string[],
  { env, nodeArgs = [] }: NodeScriptOptions,
) =>
  [
    process.execPath,
    [...nodeArgs, scriptPath, ...args],
    {
      stdio: 'inherit',
      env: { ...process.env, ...env } as NodeJS.ProcessEnv,
    },
  ] as const;

/**
 * Runs a JS file (a tool's command) to its end and returns whether it passed.
 * It never exits this process: the caller decides what a failure means.
 *
 * Example: runNodeScript('/…/eslint/bin/eslint.js', ['.', '--fix']);
 */
function runNodeScript(
  scriptPath: string,
  args: string[],
  options: NodeScriptOptions = {},
): boolean {
  const { status, error } = spawnSync(
    ...getSpawnParams(scriptPath, args, options),
  );

  if (error) {
    throw error;
  }

  return status === 0;
}

/** {runNodeScript} for a step the next ones need: throws unless it passed. */
function runRequiredNodeScript(
  scriptPath: string,
  args: string[],
  { toolName, ...options }: NodeScriptOptions & { toolName: string },
) {
  if (!runNodeScript(scriptPath, args, options)) {
    throw new Error(`${toolName} reported errors, see above.`);
  }
}

/**
 * Starts a JS file that runs until it is stopped (a server, a watch). This
 * process exits when it does, with its exit code.
 *
 * Example: startNodeScript('/…/webpack/bin/webpack.js', ['serve']);
 */
function startNodeScript(
  scriptPath: string,
  args: string[],
  options: NodeScriptOptions = {},
) {
  const child = spawn(...getSpawnParams(scriptPath, args, options));

  // Track the process using ProcessManager as it could live in the background after crashing
  // Examples: server stacks when files removed while server is running
  // 1. rm -rf ./dist
  // 2. rm -rf ./node_modules
  processManager.trackProcess(child);

  child.on('exit', (code) => process.exit(code ?? 1));

  return child;
}

export {
  initProcessCatchErrorLogger,
  runNodeScript,
  runRequiredNodeScript,
  startNodeScript,
};
