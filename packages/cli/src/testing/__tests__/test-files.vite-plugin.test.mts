import { describe, expect, it } from '@mainset/cli/test';

import { testFilesVitePlugin } from '../test-files.vite-plugin.mjs';

const transform = (code: string, id: string) =>
  (
    testFilesVitePlugin().transform as (
      code: string,
      id: string,
    ) => { code: string } | null
  )(code, id);

const TEST_FILE = '/project/src/__tests__/a.test.ts';
// NOTE: put together here: the plugin reads this file too, on its way to Vitest
const NAMESPACE_IMPORT = ['import', '* as styles'].join(' ');
const NODE_TEST = ['node', 'test'].join(':');
const TEST_API = ['@mainset', 'cli', 'test'].join('/');

describe('testFilesVitePlugin', () => {
  it('points the test API at vitest, so vi.mock is hoisted', () => {
    expect(
      transform(`import { it, vi } from '${TEST_API}';`, TEST_FILE)?.code,
    ).toBe(`import { it, vi } from 'vitest';`);
  });

  it('reads a CSS module the way webpack exports it', () => {
    expect(
      transform(
        `${NAMESPACE_IMPORT} from './a.module.scss';`,
        '/project/src/A.tsx',
      )?.code,
    ).toBe(`import styles from './a.module.scss';`);
    expect(
      transform(`import * as React from 'react';`, '/project/src/A.tsx'),
    ).toBeNull();
  });

  it('gives the markup of *.source.svg, the way the builders do', async () => {
    // NOTE: not in one piece: TypeScript would look for its type
    const filePath = ['./star', 'source', 'svg'].join('.');
    const { default: markup } = await import(filePath);

    expect(markup).toBe(
      '<svg viewBox="0 0 1 1"><path d="M0 0h1v1z" /></svg>\n',
    );
  });

  it('leaves every other file as it is', () => {
    expect(transform(`import { a } from './a';`, TEST_FILE)).toBeNull();
    expect(transform('export const a = 1;', '/project/src/a.ts')).toBeNull();
  });

  it("refuses a file on Node's own runner", () => {
    expect(() =>
      transform(`import { it } from '${NODE_TEST}';`, TEST_FILE),
    ).toThrow('import from "@mainset/cli/test" instead');
  });

  it('refuses a test file outside __tests__', () => {
    expect(() => transform('', '/project/src/a.test.ts')).toThrow(
      'outside a "__tests__" folder',
    );
    expect(() => transform('', 'C:\\project\\test\\a.test.mjs')).toThrow(
      'outside a "__tests__" folder',
    );
  });

  it('never looks into installed packages', () => {
    expect(
      transform('', '/project/node_modules/some-package/a.test.js'),
    ).toBeNull();
  });
});
