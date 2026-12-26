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

const toProjectFilePath = (templateFilePath: string) => {
  const fileName = path.basename(templateFilePath);

  return path.join(
    path.dirname(templateFilePath),
    FILE_NAME__BY_TEMPLATE_FILE_NAME[fileName] ?? fileName,
  );
};

/** Writes the files of a template into {targetPath}, over the ones there. */
function copyTemplate(
  templateName: 'application' | 'configuration',
  targetPath: string,
) {
  const templatePath = path.join(TEMPLATES_PATH, templateName);

  fs.readdirSync(templatePath, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(templatePath, path.join(entry.parentPath, entry.name)),
    )
    .forEach((templateFilePath) => {
      const filePath = path.join(
        targetPath,
        toProjectFilePath(templateFilePath),
      );

      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.copyFileSync(path.join(templatePath, templateFilePath), filePath);
    });
}

export { copyTemplate };
