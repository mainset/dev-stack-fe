// What a remote writes for its hosts, from Module Federation's manifest: here
// one made by hand, in a real compilation.
import { describe, expect, it } from '@mainset/cli/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Compiler, WebpackPluginInstance } from 'webpack';
import webpack from 'webpack';

import { RemoteScriptsPlugin } from '../remote-scripts.plugin.mjs';
import { RemoteStylesheetsPlugin } from '../remote-stylesheets.plugin.mjs';

const createManifestPlugin = (publicPath: string): WebpackPluginInstance => ({
  apply: ({ hooks, webpack: { sources } }: Compiler) =>
    hooks.thisCompilation.tap('ManifestPlugin', (compilation) =>
      compilation.hooks.processAssets.tap('ManifestPlugin', () => {
        compilation.emitAsset(
          'css/page.css',
          new sources.RawSource('.page { color: red; }'),
        );
        compilation.emitAsset(
          'mf-manifest.json',
          new sources.RawSource(
            JSON.stringify({
              metaData: { publicPath },
              exposes: [
                {
                  path: './page',
                  assets: {
                    js: { sync: ['js/page.js'], async: ['js/later.js'] },
                    css: { sync: ['css/page.css'], async: [] },
                  },
                },
              ],
            }),
          ),
        );
      }),
    ),
});

async function buildRemote(plugins: WebpackPluginInstance[]) {
  const folderPath = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-assets-'));

  try {
    fs.writeFileSync(path.join(folderPath, 'index.js'), '');

    const stats = await new Promise<webpack.Stats>((resolve, reject) => {
      webpack(
        {
          mode: 'development',
          context: folderPath,
          entry: './index.js',
          output: { path: path.join(folderPath, 'dist') },
          plugins,
        },
        (error, result) => (error ? reject(error) : resolve(result!)),
      );
    });
    const readJson = (fileName: string) => {
      const filePath = path.join(folderPath, 'dist', fileName);

      return fs.existsSync(filePath)
        ? JSON.parse(fs.readFileSync(filePath, 'utf8'))
        : null;
    };

    return {
      warnings: stats.compilation.warnings.map(({ message }) => message),
      errors: stats.compilation.errors.map(({ message }) => message),
      stylesheets: readJson('ssr-stylesheets.json'),
      scripts: readJson('ssr-scripts.json'),
    };
  } finally {
    fs.rmSync(folderPath, { recursive: true, force: true });
  }
}

const createPlugins = () => [
  new RemoteStylesheetsPlugin(),
  new RemoteScriptsPlugin(),
];

describe('the files a remote writes for its hosts', () => {
  it('list what each exposed module needs to start', async () => {
    expect(
      await buildRemote([
        createManifestPlugin('https://cdn.example.test/remote/'),
        ...createPlugins(),
      ]),
    ).toEqual({
      warnings: [],
      errors: [],
      stylesheets: {
        './page': [
          {
            href: 'https://cdn.example.test/remote/css/page.css',
            content: '.page { color: red; }',
          },
        ],
      },
      scripts: { './page': ['https://cdn.example.test/remote/js/page.js'] },
    });
  });

  it("are not written with 'auto', which gives no URL, and say so", async () => {
    const { warnings, errors, stylesheets, scripts } = await buildRemote([
      createManifestPlugin('auto'),
      ...createPlugins(),
    ]);

    expect(errors).toEqual([]);
    expect(stylesheets).toBeNull();
    expect(scripts).toBeNull();
    expect(warnings).toEqual([
      expect.stringContaining('RemoteStylesheetsPlugin'),
      expect.stringContaining('RemoteScriptsPlugin'),
    ]);
  });

  it('fail the build without the manifest', async () => {
    const { errors } = await buildRemote(createPlugins());

    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('mf-manifest.json was not emitted');
  });
});
