import { describe, expect, it } from '@mainset/cli/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { mainsetLintStaged } from '../lint-staged.config.mjs';

const prettierPath = path.join(
  path.dirname(createRequire(import.meta.url).resolve('prettier/package.json')),
  'bin/prettier.cjs',
);

describe('lint-staged config', () => {
  it('formats what Prettier knows, and lets the other files pass', () => {
    const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-staged-'));

    try {
      const files = {
        'code.js': 'const a = "b"',
        Makefile: 'all:\n\techo done\n',
      };

      for (const [name, content] of Object.entries(files)) {
        fs.writeFileSync(path.join(folderPath, name), content);
      }

      for (const command of mainsetLintStaged['*']) {
        const [tool, ...args] = command.split(' ');

        expect(tool).toBe('prettier');
        // NOTE: throws unless the command passes
        execFileSync(
          process.execPath,
          [prettierPath, ...args, ...Object.keys(files)],
          { cwd: folderPath, stdio: 'pipe' },
        );
      }

      expect(
        fs.readFileSync(path.join(folderPath, 'code.js'), 'utf8'),
      ).toContain(';');
      expect(fs.readFileSync(path.join(folderPath, 'Makefile'), 'utf8')).toBe(
        files.Makefile,
      );
    } finally {
      fs.rmSync(folderPath, { recursive: true, force: true });
    }
  });
});
