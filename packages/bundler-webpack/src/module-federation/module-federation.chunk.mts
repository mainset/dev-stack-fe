import { createRequire } from 'module';
import path from 'path';
import type { Configuration } from 'webpack';

import type { ModuleFederationPluginOptions } from './module-federation.types.mjs';

// The file names a remote's build emits — part of its contract with whatever
// deploys and loads it.
const REMOTE_ENTRY_FILENAME__WEBAPP = 'remoteEntry.js';
const REMOTE_ENTRY_FILENAME__SSR = 'ssr-remoteEntry.js';
// NOTE: written next to the webapp build, but read by the hosts' SSR — deploy
// it with the server build (ssr-remoteEntry.js), not with the browser files,
// so it switches together with the server code that renders the markup.
const SSR_STYLESHEETS_FILENAME = 'ssr-stylesheets.json';
// NOTE: the same, for the browser scripts each exposed module needs — which
// the hosts' SSR preloads (see RemoteScriptsPlugin). Deploy it with the server
// build too.
const SSR_SCRIPTS_FILENAME = 'ssr-scripts.json';

// NOTE: without this, the webapp entry consumes the shared singletons
// synchronously before Module Federation's share-scope negotiation gets an
// async tick to run, throwing RUNTIME-006 ("Invalid loadShareSync function
// call") on every load. {asyncStartup} wraps entry startup in an async
// boundary so the negotiation can complete first.
const ASYNC_STARTUP__MODULE_FEDERATION_CONFIG_CHUNK: Partial<ModuleFederationPluginOptions> =
  {
    experiments: { asyncStartup: true },
  };

// NOTE: a remote's types are emitted by dev-stack-fe's TypeScript 7 (its
// {@typescript/native}, the {typescript} 7 package). The DTS plugin runs the
// {bin.tsc} of whatever {typescript} resolves from the app — there,
// dev-stack-fe's {typescript} (the TypeScript 6 API for tooling), whose bin is
// {tsc6}: "#TYPE-001 Failed to generate type declaration". It still reads the
// tsconfig and lists the files through that API; only the emit runs this
// {tsc}, as `node <tsc>` so it needs no executable bit (nor a shebang on Windows).
const resolveTypeScriptCompilerPath = () => {
  const requireFromDevStackFe = createRequire(
    import.meta.resolve('@mainset/dev-stack-fe/eslint'),
  );
  const packageJsonPath = requireFromDevStackFe.resolve(
    '@typescript/native/package.json',
  );
  const { bin } = requireFromDevStackFe(packageJsonPath) as {
    bin: { tsc: string };
  };

  return path.resolve(path.dirname(packageJsonPath), bin.tsc);
};

const TYPESCRIPT__MODULE_FEDERATION_CONFIG_CHUNK: Partial<ModuleFederationPluginOptions> =
  {
    dts: {
      generateTypes: {
        compilerInstance: `"${process.execPath}" "${resolveTypeScriptCompilerPath()}"`,
      },
    },
  };

// NOTE: Module Federation's tooling writes into all three folders on every
// compile — the DTS plugin a scratch {tsconfig.<hash>.json} into
// node_modules/.federation, the manifest plugin {mf-manifest.json} into dist,
// and {@module-federation/error-codes} a diagnostics dump into .mf/ (on every
// reported error, at a hardcoded path). Each rewrite bumps mtime even with
// identical content, which a polling watcher reads as a source change: a
// self-sustaining rebuild loop, and a TS error in an exposed module surfaces
// as that loop instead of an error message. None of them is ever a source
// input, so they are excluded outright.
const WATCH_OPTIONS__MODULE_FEDERATION__WEBPACK_CONFIG_CHUNK: Configuration = {
  watchOptions: {
    ignored: ['**/node_modules/**', '**/dist/**', '**/.mf/**'],
  },
};

// Opt-in preset (pass it as {pluginOptions}) for running the dev build inside
// Docker on macOS/Windows: bind-mount file sharing doesn't propagate native fs
// events reliably, so webpack falls back to polling and can't tell "my own
// generated output changed" from a real edit.
// - dts: a host downloads its remotes' types to {@mf-types} in the app root —
//   the bind mount. Redirected into node_modules, which Docker setups usually
//   mask with an anonymous volume. Not the types a remote generates: those are
//   in {dist}, which is not watched, and hosts ask for them by that name.
// - dev: "hot types reload" hardcodes its output to {<app root>/.dev-server}
//   (no option to move it), so it is turned off. Live reload of the remote's
//   code is unaffected.
const DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK: Partial<ModuleFederationPluginOptions> =
  {
    dts: {
      consumeTypes: { typesFolder: 'node_modules/.mf-types' },
    },
    dev: { disableHotTypesReload: true },
  };

export {
  ASYNC_STARTUP__MODULE_FEDERATION_CONFIG_CHUNK,
  DOCKER_SAFE__MODULE_FEDERATION_CONFIG_CHUNK,
  REMOTE_ENTRY_FILENAME__SSR,
  REMOTE_ENTRY_FILENAME__WEBAPP,
  SSR_SCRIPTS_FILENAME,
  SSR_STYLESHEETS_FILENAME,
  TYPESCRIPT__MODULE_FEDERATION_CONFIG_CHUNK,
  WATCH_OPTIONS__MODULE_FEDERATION__WEBPACK_CONFIG_CHUNK,
};
