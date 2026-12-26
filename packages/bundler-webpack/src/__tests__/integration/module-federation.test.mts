// An SSR host and its remote, built with one call each and served together.
// They run the built packages: `pnpm run build:packages` comes first.
import { afterAll, describe, expect, it } from '@mainset/cli/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RUN__TIMEOUT_MS,
  buildApp,
  createApp,
  getFreePort,
  removeApps,
  serveApp,
} from '../helpers/app-project.mjs';

const COMMON_FILES = {
  'package.json': '{ "name": "small-app", "type": "module" }',
  'src/index.template.html': '<!doctype html><html><body></body></html>',
};

const createRemoteFiles = (port: number) => ({
  ...COMMON_FILES,
  'config/webpack.config.mjs': `
    import { generateModuleFederationWebpackConfig } from '@mainset/bundler-webpack/module-federation';

    export default generateModuleFederationWebpackConfig(
      {
        name: 'shop',
        exposes: { './page': './src/page.ts' },
        ssrPublicPath: 'http://localhost:${port}/',
        pluginOptions: { dts: false },
      },
      { output: { publicPath: 'https://cdn.example.test/shop/' } },
    );`,
  'config/ssr-server.config.mts': `
    export default {
      serveStatics: [{ rootPath: './dist/public' }],
      renderSSRContentByPath: { '/{*any}': async () => ({ html: 'the shop alone' }) },
    };`,
  'src/index.ts': `import('./page');`,
  'src/page.ts': `
    import dotUrl from './dot.png';

    export const renderPage = async () => {
      const { lazyText } = await import('./lazy');

      return \`<img src="\${dotUrl}"><p>\${lazyText}</p>\`;
    };`,
  'src/lazy.ts': `export const lazyText = 'loaded lazily from the remote';`,
});

const createHostFiles = (remotes: string) => ({
  ...COMMON_FILES,
  'config/webpack.config.mjs': `
    import { generateModuleFederationWebpackConfig } from '@mainset/bundler-webpack/module-federation';

    export default generateModuleFederationWebpackConfig({
      name: 'host',
      remotes: ${remotes},
      pluginOptions: { dts: false },
    });`,
  'config/ssr-server.config.mts': `
    import { renderApp } from '../src/app';

    export default {
      serveStatics: [{ rootPath: './dist/public' }],
      renderSSRContentByPath: { '/{*any}': async () => ({ html: await renderApp() }) },
    };`,
  'src/index.ts': `import('./app').then(({ renderApp }) => renderApp());`,
});

/** What a host of remotes its server loads needs: see the docs. */
const SSR_HOST_FILES = {
  'config/ssr-server.entry.mts': `
    const { default: ssrServerConfig } = await import(/* webpackMode: "eager" */ './ssr-server.config.mts');

    export default ssrServerConfig;`,
};

const CHAT__REMOTE = `{ webappEntry: 'https://cdn.example.test/chat/remoteEntry.js', browserOnly: true }`;

afterAll(removeApps);

describe.concurrent('Module Federation', { timeout: RUN__TIMEOUT_MS }, () => {
  it("renders a remote's page on the host's server once it is up, not a browser-only one", async () => {
    const remotePort = await getFreePort();
    const remotePath = createApp(createRemoteFiles(remotePort));
    const hostPath = createApp({
      ...SSR_HOST_FILES,
      ...createHostFiles(`{
        shop: {
          webappEntry: 'https://cdn.example.test/shop/remoteEntry.js',
          ssrServerEntry: 'http://localhost:${remotePort}/ssr-remoteEntry.js',
        },
        chat: ${CHAT__REMOTE},
      }`),
      'src/app.ts': `
        export const renderApp = async () => {
          const { renderPage } = await import('shop/page').catch(() => ({
            renderPage: async () => 'the shop is down',
          }));
          const chat = await import('chat/widget').catch((error: Error) => error.message);

          return \`<main>\${await renderPage()}</main><aside>\${chat}</aside>\`;
        };`,
    });

    await Promise.all([buildApp(remotePath), buildApp(hostPath)]);
    const host = await serveApp(hostPath);

    // NOTE: twice: webpack kept the module that had thrown, without its exports,
    // and the second import of it "succeeded"
    expect(await host.fetchPage('/')).toContain('the shop is down');
    expect(await host.fetchPage('/')).toContain('the shop is down');

    const remote = await serveApp(remotePath, [], { PORT: String(remotePort) });
    expect(await remote.fetchPage('/')).toBe('the shop alone');

    const html = await host.fetchPage('/');

    expect(html).toContain('loaded lazily from the remote');
    expect(html).toMatch(
      /src="https:\/\/cdn\.example\.test\/shop\/assets\/images\/dot\.\w+\.png"/u,
    );
    expect(html).toContain(
      `"chat/widget" is of a browser-only Module Federation remote`,
    );
    expect(fs.readdirSync(path.join(remotePath, 'dist/public'))).toEqual(
      expect.arrayContaining([
        'remoteEntry.js',
        'ssr-remoteEntry.js',
        'ssr-scripts.json',
        'ssr-stylesheets.json',
      ]),
    );
  });

  it('needs no server entry in a host of browser-only remotes', async () => {
    const hostPath = createApp({
      ...createHostFiles(`{ chat: ${CHAT__REMOTE} }`),
      'src/app.ts': `
        export const renderApp = () =>
          import('chat/widget').then(() => 'loaded', () => 'the fallback');`,
    });

    await buildApp(hostPath);
    const host = await serveApp(hostPath);

    expect(await host.fetchPage('/')).toBe('the fallback');
  });

  it("gives a remote's types the name hosts ask for, in Docker too", async () => {
    const remotePath = createApp({
      ...createRemoteFiles(3001),
      'config/webpack.config.mjs': `
        import {
          DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK,
          generateModuleFederationWebpackConfig,
        } from '@mainset/bundler-webpack/module-federation';

        export default generateModuleFederationWebpackConfig(
          {
            name: 'shop',
            exposes: { './page': './src/typed.ts' },
            pluginOptions: DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK,
          },
          { output: { publicPath: 'https://cdn.example.test/shop/' } },
        );`,
      'src/typed.ts': `export const answer: number = 42;`,
      'src/index.ts': `import('./typed');`,
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          module: 'esnext',
          moduleResolution: 'bundler',
          rootDir: '.',
          types: [],
        },
        include: ['src/typed.ts'],
      }),
    });
    // NOTE: Module Federation makes the types with the app's own TypeScript
    fs.symlinkSync(
      fileURLToPath(
        new URL(
          '../../../../dev-stack-fe/node_modules/typescript',
          import.meta.url,
        ),
      ),
      path.join(remotePath, 'node_modules/typescript'),
      'junction',
    );

    await buildApp(remotePath);

    expect(fs.readdirSync(path.join(remotePath, 'dist/public'))).toContain(
      '@mf-types.zip',
    );
  });

  it('refuses a remote with no address for the server', async () => {
    const hostPath = createApp({
      ...SSR_HOST_FILES,
      ...createHostFiles(
        `{ shop: { webappEntry: 'https://cdn.example.test/remoteEntry.js', ssrServerEntry: process.env.MISSING_URL } }`,
      ),
      'src/app.ts': `export const renderApp = async () => '';`,
    });

    await expect(buildApp(hostPath)).rejects.toThrow(
      'remote "shop" has no {ssrServerEntry}. If only the browser loads it, set {browserOnly: true}',
    );
  });
});
