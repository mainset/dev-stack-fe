import { spawnSync } from 'child_process';
import path from 'path';

import {
  findPackagePath,
  resolvePackageBinPath,
  runtimePathById,
} from '../../runtime/index.mjs';
import { runRequiredNodeScript, startNodeScript } from '../../utils/index.mjs';

/**
 * The {tsc} to compile with: the one @mainset/dev-stack-fe comes with, whose
 * version its tsconfig presets are for; or the project's own TypeScript.
 */
function getTscCLICommandPath() {
  const devStackPackagePath = findPackagePath('@mainset/dev-stack-fe');
  const typeScriptPackagePath =
    (devStackPackagePath &&
      findPackagePath('@typescript/native', devStackPackagePath)) ??
    findPackagePath('typescript');

  if (!typeScriptPackagePath) {
    throw new Error(
      `TypeScript is not installed — add "@mainset/dev-stack-fe" to the project's devDependencies.`,
    );
  }

  return resolvePackageBinPath(typeScriptPackagePath, 'tsc');
}

interface TypeScriptCompileParams {
  tscCLICommandPath: string;
  configPath: string;
}

/** Whether the config, with those it extends, has {noEmit}. */
function isTypeScriptCheckOnlyConfig({
  tscCLICommandPath,
  configPath,
}: TypeScriptCompileParams) {
  const { stdout } = spawnSync(
    process.execPath,
    [tscCLICommandPath, '--showConfig', '--project', configPath],
    { encoding: 'utf8' },
  );

  // NOTE: not parsed: a config TypeScript can't read gives its errors here, and the
  // compilation reports them
  return /"noEmit": true/u.test(stdout);
}

// Source code
function execImmediateTypeScriptCompileSourceCode({
  tscCLICommandPath,
  configPath,
}: TypeScriptCompileParams) {
  console.log('\n📦 Compiling Source Code with TypeScript ...');
  runRequiredNodeScript(tscCLICommandPath, ['--project', configPath], {
    toolName: 'TypeScript',
  });
}

/** Only reports the type errors: no file is written, whatever the config says. */
function execImmediateTypeScriptCheckSourceCode({
  tscCLICommandPath,
  configPath,
}: TypeScriptCompileParams) {
  console.log('\n🔎 Checking the types of Source Code with TypeScript ...');
  runRequiredNodeScript(
    tscCLICommandPath,
    ['--project', configPath, '--noEmit'],
    { toolName: 'TypeScript' },
  );
}

function runStreamingTypeScriptCompileSourceCode({
  tscCLICommandPath,
  configPath,
}: TypeScriptCompileParams) {
  console.log('\n📦 Compiling Source Code with TypeScript in watch mode ...');
  startNodeScript(tscCLICommandPath, ['--project', configPath, '--watch']);
}

// Type only — for a package whose JS another tool builds (`ms-cli node-sourcer`)
const getTypeScriptTypeOnlyConfigPath = () =>
  path.join(runtimePathById.root, './tsconfig.build-type.json');

function execImmediateTypeScriptCompileTypeOnly({
  tscCLICommandPath,
}: Pick<TypeScriptCompileParams, 'tscCLICommandPath'>) {
  console.log('\n📝 Compiling .d.ts Types in build mode ...');
  runRequiredNodeScript(
    tscCLICommandPath,
    ['--project', getTypeScriptTypeOnlyConfigPath()],
    { toolName: 'TypeScript' },
  );
}

function runStreamingTypeScriptCompileTypeOnly({
  tscCLICommandPath,
}: Pick<TypeScriptCompileParams, 'tscCLICommandPath'>) {
  console.log('\n📝 Compiling .d.ts Types in watch mode ...');
  startNodeScript(tscCLICommandPath, [
    '--project',
    getTypeScriptTypeOnlyConfigPath(),
    '--watch',
  ]);
}

export {
  execImmediateTypeScriptCheckSourceCode,
  execImmediateTypeScriptCompileSourceCode,
  execImmediateTypeScriptCompileTypeOnly,
  getTscCLICommandPath,
  isTypeScriptCheckOnlyConfig,
  runStreamingTypeScriptCompileSourceCode,
  runStreamingTypeScriptCompileTypeOnly,
};
