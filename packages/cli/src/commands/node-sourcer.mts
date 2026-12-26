import { Command, Option } from 'commander';

import { initProcessCatchErrorLogger } from '../utils/index.mjs';
import type { NodeSourcerTarget } from './process-runner-chunks/index.mjs';
import {
  NODE_SOURCER_TARGETS,
  execImmediatePurgeDist,
  execImmediateRslibBuild,
  execImmediateTypeScriptCompileTypeOnly,
  getRslibCLICommandPath,
  getRslibPresetConfigPath,
  getTscCLICommandPath,
  runStreamingRslibBuild,
  runStreamingTypeScriptCompileTypeOnly,
} from './process-runner-chunks/index.mjs';
import { resolveConfigPath } from './resolve-config-path.mjs';

const NODE_SOURCER_EXEC_TYPES = ['build', 'watch'] as const;

interface NodeSourcerOptions {
  exec: (typeof NODE_SOURCER_EXEC_TYPES)[number];
  config?: string;
  target: NodeSourcerTarget;
  bundless: boolean;
}

function registerNodeSourcerCommand(program: Command) {
  program
    .command('node-sourcer')
    .description('Build or watch a package with Rslib, and write its types')
    .addOption(
      new Option('-e, --exec <type>', 'Execution mode')
        .choices(NODE_SOURCER_EXEC_TYPES)
        .makeOptionMandatory(),
    )
    .option(
      '-c, --config <path>',
      'Path to an Rslib config file (default: ./rslib.config.mts)',
    )
    .addOption(
      new Option('-t, --target <name>', 'What the package is for')
        .choices(NODE_SOURCER_TARGETS)
        .default('node'),
    )
    .option(
      '--bundless',
      'Compile every source file on its own, instead of one bundle',
      false,
    )
    .action(({ exec, config, target, bundless }: NodeSourcerOptions) => {
      console.log(`\n🏗️  [mainset cli] node-sourcer: ${exec}`);

      try {
        // NOTE: all before the purge: with a tool or the config missing, the
        // last build stays
        const tscCLICommandPath = getTscCLICommandPath();
        const rslibBuildParams = {
          rslibCLICommandPath: getRslibCLICommandPath(),
          configPath: resolveConfigPath({
            customPath: config,
            projectPaths: ['./rslib.config.mts'],
            getPresetPath: () => getRslibPresetConfigPath(target),
          }),
          bundless,
        };

        if (exec === 'watch') {
          // NOTE: no purge of {dist} here, unlike the build: the previous
          // build's files stay in place while the watch rewrites them, so
          // whatever imports this package meanwhile (another package's watch,
          // an app's dev server started in parallel) never finds them missing.
          // A source file deleted since then keeps its stale output until the
          // next build.
          runStreamingRslibBuild(rslibBuildParams);
          runStreamingTypeScriptCompileTypeOnly({ tscCLICommandPath });

          return;
        }

        execImmediatePurgeDist();
        execImmediateRslibBuild(rslibBuildParams);
        execImmediateTypeScriptCompileTypeOnly({ tscCLICommandPath });

        console.log('\n✅ Build completed successfully\n');
      } catch (error) {
        initProcessCatchErrorLogger('node-sourcer', error, exec);
      }
    });
}

export { registerNodeSourcerCommand };
