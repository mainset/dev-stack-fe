import fs from 'fs';
import type { Plugin } from 'vite';

const NODE_TEST_IMPORT = /\b(?:from|import)\s*\(?\s*['"]node:test['"]/u;
const TEST_API_IMPORT = /(\bfrom\s*)(['"])@mainset\/cli\/test\2/gu;
const CSS_MODULE_NAMESPACE_IMPORT =
  /\bimport\s*\*\s*as\s+([\w$]+)(\s+from\s*['"][^'"]+\.module\.(?:css|scss|sass)['"])/gu;
const TEST_FILE_NAME = /\.test\.(?:[jt]sx?|m[jt]s)$/u;
const SOURCE_SVG_FILE_NAME = /\.source\.svg$/u;

/**
 * What the project's files go through before Vitest reads them:
 *
 * - `@mainset/cli/test` becomes `vitest`: Vitest moves {vi.mock} above the
 *   imports only in files that import {vi} from that very name.
 * - A file on Node's own runner (`node:test`) is an error. Vitest doesn't see
 *   its tests: they run on the side, and a failed one fails nothing.
 * - So is a test file outside {__tests__}, where nothing keeps it out of a
 *   package's build or an image.
 * - `import * as styles` from a CSS module becomes `import styles`: webpack
 *   exports each class by name, Vitest one object, so every name would be
 *   undefined.
 * - `*.source.svg` gives the SVG's markup, as both builders do. Vite has a
 *   `data:` URL for every image.
 */
function testFilesVitePlugin(): Plugin {
  return {
    name: 'mainset-cli:test-files',
    enforce: 'pre',
    load(id) {
      return SOURCE_SVG_FILE_NAME.test(id)
        ? `export default ${JSON.stringify(fs.readFileSync(id, 'utf8'))};`
        : null;
    },
    transform(code, id) {
      const filePath = id.split('?')[0]!.replace(/\\/gu, '/');

      if (filePath.includes('/node_modules/')) {
        return null;
      }

      if (TEST_FILE_NAME.test(filePath) && !filePath.includes('/__tests__/')) {
        throw new Error(
          `[mainset cli][test] "${filePath}" is outside a "__tests__" folder: move it into one, next to the code it tests`,
        );
      }

      if (NODE_TEST_IMPORT.test(code)) {
        throw new Error(
          `[mainset cli][test] "${filePath}" imports "node:test", whose results Vitest can't see: import from "@mainset/cli/test" instead`,
        );
      }

      const transformedCode = code
        .replace(TEST_API_IMPORT, '$1$2vitest$2')
        .replace(CSS_MODULE_NAMESPACE_IMPORT, 'import $1$2');

      return transformedCode === code
        ? null
        : { code: transformedCode, map: null };
    },
  };
}

export { testFilesVitePlugin };
