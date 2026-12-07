import { Command } from 'commander';
import path from 'path';

import { runtimePathById } from '../runtime/index.mjs';
import {
  consoleColorize,
  initProcessCatchErrorLogger,
} from '../utils/index.mjs';
import {
  execImmediatePurgeDist,
  execImmediateTypeScriptCompileSourceCode,
  execImmediateTypeScriptCompileTypeOnly,
  runStreamingTypeScriptCompileSourceCode,
  runStreamingTypeScriptCompileTypeOnly,
} from './process-runner-chunks/index.mjs';

function registerSourceCodeCommand(program: Command) {
  program
    .command('source-code')
    .description('Run source code compile or watch using TypeScript')
    .requiredOption('-e, --exec <type>', 'Execution mode: compile or watch')
    // .option('-b, --builder <builder>', 'Compiler tool (default: tsc)', 'tsc')
    .option('-c, --config <path>', 'Path to config file', './tsconfig.json')
    .action((options) => {
      // Step 0: determinate command params
      const typeScriptSourceCodeConfigPath = path.join(
        runtimePathById.root,
        options.config,
      );

      if (options.exec === 'compile') {
        // ========== Compile mode ==========
        console.log('\n🏗️  [mainset cli] source-code: compile');

        try {
          // Step 1: purge dist folder
          execImmediatePurgeDist();

          // Step 2: compile source code
          execImmediateTypeScriptCompileSourceCode({
            configPath: typeScriptSourceCodeConfigPath,
          });

          // Step 3: compile type only
          execImmediateTypeScriptCompileTypeOnly();

          console.log('\n✅ Build completed successfully\n');
        } catch (error) {
          initProcessCatchErrorLogger('source-code', error, 'compile');
        }
      } else if (options.exec === 'watch') {
        // ========== Watch mode ==========
        console.log('\n🏗️  [mainset cli] source-code: watch');

        try {
          // NOTE: no purge of {dist} here, unlike the build: the previous
          // build's files stay in place while the watch rewrites them, so
          // whatever imports this package meanwhile (another package's watch,
          // an app's dev server started in parallel) never finds them missing.
          // A source file deleted since then keeps its stale output until the
          // next build.

          // Step 1: watch source code
          runStreamingTypeScriptCompileSourceCode({
            configPath: typeScriptSourceCodeConfigPath,
          });

          // Step 2: watch type only
          runStreamingTypeScriptCompileTypeOnly();
        } catch (error) {
          initProcessCatchErrorLogger('source-code', error, 'watch');
        }
      } else {
        console.error(
          consoleColorize(
            'BRIGHT_YELLOW',
            `[mainset cli][source-code] Unknown exec mode: "${options.exec}"`,
          ),
        );
        process.exit(1);
      }
    });
}

export { registerSourceCodeCommand };
