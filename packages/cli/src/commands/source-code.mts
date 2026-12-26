import { Command, Option } from 'commander';

import { initProcessCatchErrorLogger } from '../utils/index.mjs';
import {
  execImmediatePurgeDist,
  execImmediateTypeScriptCheckSourceCode,
  execImmediateTypeScriptCompileSourceCode,
  getTscCLICommandPath,
  isTypeScriptCheckOnlyConfig,
  runStreamingTypeScriptCompileSourceCode,
} from './process-runner-chunks/index.mjs';
import { resolveCustomConfigPath } from './resolve-config-path.mjs';

const SOURCE_CODE_EXEC_TYPES = ['compile', 'watch', 'check'] as const;

interface SourceCodeOptions {
  exec: (typeof SOURCE_CODE_EXEC_TYPES)[number];
  config: string;
}

function registerSourceCodeCommand(program: Command) {
  program
    .command('source-code')
    .description('Compile, watch or type-check a package with TypeScript')
    .addOption(
      new Option('-e, --exec <type>', 'Execution mode')
        .choices(SOURCE_CODE_EXEC_TYPES)
        .makeOptionMandatory(),
    )
    .option(
      '-c, --config <path>',
      'Path to a TypeScript config file',
      './tsconfig.json',
    )
    .action(({ exec, config }: SourceCodeOptions) => {
      console.log(`\n🏗️  [mainset cli] source-code: ${exec}`);

      try {
        // NOTE: both before the purge: with TypeScript or the config missing,
        // the last build stays
        const compileParams = {
          tscCLICommandPath: getTscCLICommandPath(),
          configPath: resolveCustomConfigPath(config),
        };

        if (exec === 'watch') {
          // NOTE: no purge of {dist} here, unlike the build: the previous
          // build's files stay in place while the watch rewrites them, so
          // whatever imports this package meanwhile (another package's watch,
          // an app's dev server started in parallel) never finds them missing.
          // A source file deleted since then keeps its stale output until the
          // next build.
          runStreamingTypeScriptCompileSourceCode(compileParams);

          return;
        }

        // NOTE: {compile} with {noEmit} is how a type check was run before {check}
        // was there: it writes nothing, so it must not empty {dist} either
        const isCheckOnlyConfig =
          exec === 'compile' && isTypeScriptCheckOnlyConfig(compileParams);

        if (isCheckOnlyConfig) {
          console.warn(
            `\n⚠️  "${config}" has "noEmit": the types are checked, and no file is written. ms-cli source-code --exec check does the same.`,
          );
        }

        if (exec === 'check' || isCheckOnlyConfig) {
          execImmediateTypeScriptCheckSourceCode(compileParams);

          console.log('\n✅ Type check completed successfully\n');

          return;
        }

        execImmediatePurgeDist();
        // NOTE: in one run, JS into {dist/esm} and declarations into
        // {dist/types}, each with its maps
        execImmediateTypeScriptCompileSourceCode(compileParams);

        console.log('\n✅ Build completed successfully\n');
      } catch (error) {
        initProcessCatchErrorLogger('source-code', error, exec);
      }
    });
}

export { registerSourceCodeCommand };
