// They run the built packages: `pnpm run build:packages` comes first.
import { afterAll, beforeAll, describe, expect, it } from '@mainset/cli/test';
import fs from 'node:fs';
import path from 'node:path';

import {
  RUN__TIMEOUT_MS,
  buildApp,
  createApp,
  removeApps,
  serveApp,
  startDevServer,
} from '../helpers/app-project.mjs';

const APP_FILES = {
  'package.json': '{ "name": "small-app", "type": "module" }',
  'public/robots.txt': 'User-agent: *',
  'secret.txt': 'not for the network',
  'config/ssr-server.config.mts': `
    import { renderPage } from '../src/page';

    export default {
      serveStatics: [{ rootPath: './dist/public' }],
      renderSSRContentByPath: {
        '/{*any}': async () => ({ html: await renderPage() }),
      },
    };`,
  'src/index.template.html': '<!doctype html><html><body></body></html>',
  'src/index.ts': `
    import { renderPage } from './page';

    renderPage().then((html: string) => { document.body.innerHTML = html; });`,
  'src/page.ts': `
    import dotUrl from './dot.png';
    import { dot } from './page.module.scss';

    export const renderPage = async () => {
      const { lazyText } = await import('./lazy');

      return \`<img class="\${dot}" src="\${dotUrl}"><p>\${lazyText}</p>\`;
    };`,
  'src/lazy.ts': `export const lazyText = 'loaded lazily';`,
  'src/page.module.scss': '.dot { width: 10px; }',
};

/** The page the built SSR server answers with, and an image's URL in it. */
async function fetchServerPage(appPath: string) {
  const { origin, fetchPage } = await serveApp(appPath);
  const html = await fetchPage('/en/docs/page');

  return { origin, html, imageUrl: /src="([^"]*)"/u.exec(html)?.[1] };
}

const listFiles = (folderPath: string) => fs.readdirSync(folderPath).sort();

afterAll(removeApps);

describe.concurrent('a web app', { timeout: RUN__TIMEOUT_MS }, () => {
  it('has the same image URL from the server and in the browser', async () => {
    const appPath = createApp(APP_FILES);
    await buildApp(appPath);

    const [imageName] = listFiles(
      path.join(appPath, 'dist/public/assets/images'),
    );
    const { origin, html, imageUrl } = await fetchServerPage(appPath);

    expect(html).toContain('loaded lazily');
    expect(imageUrl).toBe(`/assets/images/${imageName}`);
    expect(
      (await fetch(`${origin}${imageUrl}`)).headers.get('content-type'),
    ).toBe('image/png');
    expect(html).toContain('loaded lazily');
  });

  it("follows the app's own publicPath, on the server too", async () => {
    const appPath = createApp({
      ...APP_FILES,
      'config/webpack.config.mjs': `
        import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

        export default generateEnvBasedWebpackConfig({
          output: { publicPath: 'https://cdn.example.test/app/' },
          module: {
            rules: [{ test: /\\.txt$/u, type: 'asset', parser: { dataUrlCondition: { maxSize: 1 } } }],
          },
        });`,
      'src/lazy.ts': `
        import noteUrl from './note.txt';

        export const lazyText = 'loaded lazily, ' + noteUrl;`,
      'src/note.txt': 'a file with a rule of the project',
    });
    await buildApp(appPath);

    const { html, imageUrl } = await fetchServerPage(appPath);

    expect(html).toMatch(/loaded lazily, https:\/\/cdn\.example\.test\/app\//u);

    expect(imageUrl).toMatch(
      /^https:\/\/cdn\.example\.test\/app\/assets\/images\/dot\./u,
    );
    // NOTE: the server's own chunks are next to it, not on the CDN
    expect(html).toContain('loaded lazily');
  });

  it('renames only the files that changed', async () => {
    const [before, afterScriptChange, afterStyleChange] = await Promise.all(
      [
        {},
        {
          'src/index.ts': `${APP_FILES['src/index.ts']}\nconsole.log('changed');`,
        },
        { 'src/page.module.scss': '.dot { width: 20px; }' },
      ].map(async (files) => {
        const appPath = createApp({ ...APP_FILES, ...files });
        await buildApp(appPath, ['--serveMode', 'csr']);

        return {
          js: listFiles(path.join(appPath, 'dist/js')),
          css: listFiles(path.join(appPath, 'dist/css')),
        };
      }),
    );

    expect(afterScriptChange!.css).toEqual(before!.css);
    expect(afterScriptChange!.js).not.toEqual(before!.js);
    expect(afterStyleChange!.js).toEqual(before!.js);
    expect(afterStyleChange!.css).not.toEqual(before!.css);
  });
});

describe('the dev server of a client-rendered app', () => {
  let origin: string;

  beforeAll(async () => {
    const appPath = createApp({
      ...APP_FILES,
      // NOTE: a new app has no {.env} yet: the rule is off, the server starts
      'config/proxy.config.mjs': `export default { '/api/': { pathFilter: '/api/', target: process.env.MISSING_URL } };`,
    });
    origin = await startDevServer(appPath);
  }, RUN__TIMEOUT_MS);

  it("serves the app and its `public` folder, not the project's files", async () => {
    const [page, robots, secret] = await Promise.all(
      ['/', '/robots.txt', '/secret.txt'].map((url) =>
        fetch(`${origin}${url}`),
      ),
    );

    expect(await page!.text()).toContain('<script');
    expect(await robots!.text()).toBe('User-agent: *');
    expect(secret!.status).toBe(404);
  });
});

describe.concurrent(
  'the options of the config',
  { timeout: RUN__TIMEOUT_MS },
  () => {
    const readScripts = (appPath: string) => {
      const scriptsPath = path.join(appPath, 'dist/js');

      return listFiles(scriptsPath)
        .map((name) => fs.readFileSync(path.join(scriptsPath, name), 'utf8'))
        .join('\n');
    };

    it('compile the app for the browsers of its `.browserslistrc`', async () => {
      const [byDefault, modern, ie11] = await Promise.all(
        [
          {},
          { '.browserslistrc': 'chrome >= 120' },
          { '.browserslistrc': 'ie 11' },
        ].map(async (files) => {
          const appPath = createApp({
            ...APP_FILES,
            // NOTE: a part loaded later with styles has code of its own
            'src/lazy.ts': `import './lazy.scss'; export const lazyText = 'loaded lazily';`,
            'src/lazy.scss': 'p { color: red; }',
            ...files,
          });
          await buildApp(appPath, ['--serveMode', 'csr']);

          return readScripts(appPath);
        }),
      );

      expect(modern).toMatch(/\basync\b/u);
      // NOTE: the app's own code only: webpack's runtime has `=>` in it
      expect(byDefault).not.toMatch(/\basync\b/u);
      // NOTE: webpack reads the file too, so all of it is ES5
      expect(ie11).not.toMatch(/=>|\bconst\b|\basync\b/u);
    });

    it('reach the build they are for', async () => {
      const appPath = createApp({
        ...APP_FILES,
        // NOTE: as TypeScript names the files of an ES module's imports
        'src/index.ts': `
        import './page.module.scss';
        import { fromTs } from './from-ts.js';
        import { fromMts } from './from-mts.mjs';
        import { fromMts as again } from './from-mts';

        console.log(fromTs, fromMts, again, API_URL, FLAGS.beta, typeof MISSING);`,
        'src/from-ts.ts': `export const fromTs: string = 'from a ts file';`,
        'src/from-mts.mts': `export const fromMts: string = 'from an mts file';`,
        'config/postcss.config.mjs': `
        export default { plugins: [{ postcssPlugin: 'test', Declaration(node) { if (node.value === '10px') node.value = '77px'; } }] };`,
        'config/webpack.config.mjs': `
        import { BuildConstantsPlugin, generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

        export default generateEnvBasedWebpackConfig(
          {},
          {
            extend: {
              webapp: {
                plugins: [
                  new BuildConstantsPlugin({
                    API_URL: 'https://api.example.test/"quoted"',
                    FLAGS: { beta: true },
                    MISSING: undefined,
                  }),
                ],
              },
              ssrServer: (config) => ({
                ...config,
                output: { ...config.output, path: config.output.path + '-moved' },
              }),
            },
          },
        );`,
      });
      await buildApp(appPath);

      const scriptsPath = path.join(appPath, 'dist/public/js');
      const scripts = listFiles(scriptsPath)
        .map((name) => fs.readFileSync(path.join(scriptsPath, name), 'utf8'))
        .join('\n');
      const stylesPath = path.join(appPath, 'dist/public/css');
      const [stylesName] = listFiles(stylesPath);

      expect(scripts).toContain('from a ts file');
      expect(scripts).toContain('from an mts file');
      expect(scripts).toContain('https://api.example.test/"quoted"');
      expect(scripts).not.toMatch(/API_URL|FLAGS|MISSING/u);
      expect(
        fs.readFileSync(path.join(stylesPath, stylesName!), 'utf8'),
      ).toContain('77px');
      expect(listFiles(path.join(appPath, 'dist'))).toEqual([
        'private-moved',
        'public',
      ]);
    });

    it('give the page to every URL, from under the public path', async () => {
      const appPath = createApp({
        ...APP_FILES,
        'config/webpack.config.mjs': `
        import { generateEnvBasedWebpackConfig } from '@mainset/bundler-webpack';

        export default generateEnvBasedWebpackConfig({ output: { publicPath: '/shop/' } });`,
      });
      const origin = await startDevServer(appPath);
      const page = await fetch(`${origin}/shop/cart/42`, {
        headers: { Accept: 'text/html' },
      });

      expect(await page.text()).toContain('src="/shop/js/main.js"');
    });
  },
);
