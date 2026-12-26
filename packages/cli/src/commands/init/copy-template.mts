import fs from 'fs';
import path from 'path';

import { runtimePathById } from '../../runtime/index.mjs';

// NOTE: from {dist/esm/runtime}: the templates are published as they are in {src}
const TEMPLATES_PATH = path.resolve(
  runtimePathById.msCLISrc,
  '../../../src/commands/init/templates',
);

// NOTE: npm never packs a {.gitignore}, and leaves out what the ones it finds
// ignore: in a template it has another name.
const FILE_NAME__BY_TEMPLATE_FILE_NAME: Record<string, string> = {
  _gitignore: '.gitignore',
};

// NOTE: written for the project by its people: a template can't stand in for them
const FILE_NAMES__NEVER_OVERWRITTEN = ['AGENTS.md', 'CLAUDE.md'];

const toProjectFilePath = (templateFilePath: string) => {
  const fileName = path.basename(templateFilePath);

  return path.join(
    path.dirname(templateFilePath),
    FILE_NAME__BY_TEMPLATE_FILE_NAME[fileName] ?? fileName,
  );
};

/**
 * Writes the files of a template into {targetPath}, over the ones there or,
 * with {keepExisting}, only the missing ones. The instructions for AI agents
 * are never written over. Returns the files it kept.
 */
function copyTemplate(
  templateName: 'application' | 'configuration',
  targetPath: string,
  { keepExisting = false } = {},
) {
  const templatePath = path.join(TEMPLATES_PATH, templateName);

  const keptFilePaths: string[] = [];

  fs.readdirSync(templatePath, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(templatePath, path.join(entry.parentPath, entry.name)),
    )
    .forEach((templateFilePath) => {
      const projectFilePath = toProjectFilePath(templateFilePath);
      const filePath = path.join(targetPath, projectFilePath);

      const isKept =
        keepExisting ||
        FILE_NAMES__NEVER_OVERWRITTEN.includes(path.basename(filePath));

      if (isKept && fs.existsSync(filePath)) {
        keptFilePaths.push(projectFilePath);

        return;
      }

      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.copyFileSync(path.join(templatePath, templateFilePath), filePath);
    });

  return keptFilePaths;
}

export { copyTemplate };
