// The docs against the code: no broken link, no option or export left out.
// It runs the built packages: `pnpm run s:i` comes first.
import { describe, expect, it } from '@mainset/cli/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPOSITORY_PATH = fileURLToPath(new URL('../../', import.meta.url));
const PACKAGE_NAMES = fs.readdirSync(path.join(REPOSITORY_PATH, 'packages'));
const CLI_ENTRY_PATH = path.join(
  REPOSITORY_PATH,
  'packages/cli/dist/esm/mainset-cli.mjs',
);

const read = (filePath: string) =>
  fs.readFileSync(path.join(REPOSITORY_PATH, filePath), 'utf8');

const listPages = (folderPath: string) =>
  fs.existsSync(path.join(REPOSITORY_PATH, folderPath))
    ? fs
        .readdirSync(path.join(REPOSITORY_PATH, folderPath))
        .filter((fileName) => fileName.endsWith('.md'))
        .map((fileName) => `${folderPath}/${fileName}`)
    : [];

const listPackagePages = (packageName: string) => [
  `packages/${packageName}/README.md`,
  ...listPages(`packages/${packageName}/docs`),
];

const ALL_PAGES = [
  'README.md',
  'AGENTS.md',
  ...listPages('docs'),
  ...PACKAGE_NAMES.flatMap(listPackagePages),
];

const withoutCodeBlocks = (markdown: string) =>
  markdown.replace(/^(\s*)(`{3,})[^\n]*\n[\s\S]*?^\s*\2\s*$/gmu, '');

const withoutCode = (markdown: string) =>
  withoutCodeBlocks(markdown).replace(/`[^`\n]*`/gu, '');

const listLinks = (filePath: string) =>
  Array.from(
    // NOTE: the text of a link may be code, its address may not
    withoutCodeBlocks(read(filePath)).matchAll(/\]\(([^)\s]+)\)/gu),
    ([, target]) => target!,
  ).filter((target) => !/^[a-z]+:/u.test(target));

/** The ids GitHub gives the headings of a page. */
function listAnchors(filePath: string) {
  const countBySlug = new Map<string, number>();

  return Array.from(
    withoutCodeBlocks(read(filePath)).matchAll(/^#{1,6}\s+(.+)$/gmu),
    ([, heading]) => {
      const slug = heading!
        .replace(/\[([^\]]*)\]\([^)]*\)/gu, '$1')
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/gu, '-');
      const count = countBySlug.get(slug) ?? 0;

      countBySlug.set(slug, count + 1);

      return count === 0 ? slug : `${slug}-${count}`;
    },
  );
}

/**
 * The names in the `export { … }` of a module. Not those of `export *`: they are
 * another package's (Vitest's, Playwright's).
 */
const listExportedNames = (filePath: string) =>
  /\.m?[jt]s$/u.test(filePath)
    ? Array.from(
        read(filePath).matchAll(/^export (?:type )?\{([^}]*)\}/gmu),
        ([, names]) => names!.split(','),
      )
        .flat()
        .map((name) =>
          name
            .trim()
            .replace(/^type /u, '')
            .replace(/^.* as /u, ''),
        )
        .filter((name) => name && name !== 'default')
    : [];

const isMentioned = (docs: string, name: string) =>
  new RegExp(`(?<![\\w-])${RegExp.escape(name)}(?![\\w-])`, 'u').test(docs);

const readPackageDocs = (packageName: string) =>
  listPackagePages(packageName).map(read).join('\n');

describe('the docs', () => {
  it.each(ALL_PAGES)('%s has no broken link', (filePath) => {
    const broken = listLinks(filePath).filter((target) => {
      const [targetPath, anchor] = target.split('#');
      const linkedPath = targetPath
        ? path.join(path.dirname(filePath), targetPath)
        : filePath;

      return (
        !fs.existsSync(path.join(REPOSITORY_PATH, linkedPath)) ||
        (anchor && !listAnchors(linkedPath).includes(anchor))
      );
    });

    expect(broken).toEqual([]);
  });

  it.each(ALL_PAGES)('%s has one title and a sentence under it', (filePath) => {
    const [title, description] = read(filePath).split('\n\n');

    expect(title).toMatch(/^# \S/u);
    expect(description).toMatch(/^[^#|>\-\s][\s\S]*\.$/u);
    expect(withoutCode(read(filePath)).match(/^# /gmu)).toHaveLength(1);
  });

  it('name every package in the README', () => {
    expect(listLinks('README.md')).toEqual(
      expect.arrayContaining(
        PACKAGE_NAMES.map((packageName) => `packages/${packageName}/README.md`),
      ),
    );
  });

  describe.each(PACKAGE_NAMES)('of %s', (packageName) => {
    const packageJson = JSON.parse(
      read(`packages/${packageName}/package.json`),
    );

    it('are in its README, and in the npm package', () => {
      expect(
        [...new Set(listLinks(`packages/${packageName}/README.md`))].filter(
          (target) => /^\.\/docs\/[^#]+$/u.test(target),
        ),
      ).toHaveLength(listPages(`packages/${packageName}/docs`).length);
      expect(packageJson.files).toContain('docs');
    });

    it('name everything it exports', () => {
      const docs = readPackageDocs(packageName);
      const names = Object.entries<string | { types: string }>(
        packageJson.exports,
      )
        .filter(([entry]) => entry !== './package.json')
        .flatMap(([entry, target]) => [
          `${packageJson.name}${entry.slice(1)}`,
          ...listExportedNames(
            path.join(
              'packages',
              packageName,
              typeof target === 'string' ? target : target.types,
            ),
          ),
        ]);

      expect(names.filter((name) => !isMentioned(docs, name))).toEqual([]);
    });
  });

  describe('of ms-cli', () => {
    const readHelp = (...args: string[]) =>
      execFileSync(process.execPath, [CLI_ENTRY_PATH, ...args, '--help'], {
        encoding: 'utf8',
      });
    const commandNames = Array.from(
      readHelp()
        .split('Commands:')[1]!
        .matchAll(/^ {2}([a-z-]+)/gmu),
      ([, name]) => name!,
    ).filter((name) => name !== 'help');

    it('have a page for every command', () => {
      expect(commandNames.length).toBeGreaterThan(5);
      expect(listPages('packages/cli/docs')).toEqual(
        expect.arrayContaining(
          commandNames.map((name) => `packages/cli/docs/${name}.md`),
        ),
      );
    });

    it.each(commandNames)('name every option of %s', (commandName) => {
      const page = read(`packages/cli/docs/${commandName}.md`);
      const options = Array.from(
        readHelp(commandName).matchAll(/^ {2}(?:-\w, )?(--[\w-]+)/gmu),
        ([, option]) => option!,
      ).filter((option) => option !== '--help');

      expect(options.filter((option) => !isMentioned(page, option))).toEqual(
        [],
      );
    });
  });
});
