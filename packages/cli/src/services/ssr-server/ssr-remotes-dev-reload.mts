// Development only: notices that a Module Federation REMOTE of this SSR host
// was rebuilt (e.g. a landing page a shell renders), so the next render uses
// the remote's new code instead of the one loaded when the server started.
//
// NOTE: why this is needed on top of the compiled config watcher
// (ssr-server-config-loader.mts): a remote is built by another process, into
// another folder, so this host's {dist/private} never changes when it
// rebuilds. And a fresh import of this host's config alone would still render
// the old remote: Module Federation's runtime keeps every loaded container in
// {globalThis} (see {resetModuleFederationGlobals}), and reuses it.
//
// How a rebuild is noticed: each remote's entry URL is asked for its ETag (or
// Last-Modified). An SSR remote built by @mainset/bundler-webpack names its
// chunks by content hash, so its entry (which maps chunk ids to those names)
// is rewritten whenever any of its code changed.
//
// Nothing to configure: the remotes are read from the federation instances
// the host's config created.

interface FederationRemote {
  name: string;
  entry?: string;
  entryGlobalName?: string;
}

interface FederationInstance {
  name: string;
  options?: { remotes?: FederationRemote[] };
  moduleCache?: Map<
    string,
    { remoteInfo?: { entryGlobalName?: string } } | undefined
  >;
}

interface FederationGlobal {
  __INSTANCES__: FederationInstance[];
  __GLOBAL_PLUGIN__: unknown[];
  __SHARE__: Record<string, unknown>;
  __MANIFEST_LOADING__: Record<string, unknown>;
  __PRELOADED_ASSETS__?: Set<unknown>;
  moduleInfo: Record<string, unknown>;
}

type FederationGlobalThis = typeof globalThis & {
  __FEDERATION__?: FederationGlobal;
  __GLOBAL_LOADING_REMOTE_ENTRY__?: Record<string, unknown>;
} & Record<string, unknown>;

const federationGlobalThis = globalThis as FederationGlobalThis;

// NOTE: a render asks at most this often; requests in between trust the last
// answer. A remote's rebuild takes far longer, so nothing is missed.
const REMOTE_CHECK__MIN_INTERVAL_MS = 500;
const REMOTE_CHECK__TIMEOUT_MS = 2000;

function listRemoteEntryUrls(): Map<string, string> {
  const remoteEntryUrlByName = new Map<string, string>();

  for (const instance of federationGlobalThis.__FEDERATION__?.__INSTANCES__ ??
    []) {
    for (const remote of instance.options?.remotes ?? []) {
      if (remote.entry?.startsWith('http')) {
        remoteEntryUrlByName.set(remote.name, remote.entry);
      }
    }
  }

  return remoteEntryUrlByName;
}

// What changes when the remote's entry is rewritten; {null} when the server
// gives no validator or can't be reached (a remote still starting: no reload
// for that, the next check asks again).
async function fetchRemoteEntryVersion(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(REMOTE_CHECK__TIMEOUT_MS),
    });

    if (!response.ok) {
      return null;
    }

    return (
      response.headers.get('etag') ?? response.headers.get('last-modified')
    );
  } catch {
    return null;
  }
}

// NOTE: the same reset as {resetFederationGlobalInfo} and {performReload} of
// Module Federation's own runtime ({@module-federation/node/utils}), without
// importing it: the copy that matters is the one bundled into the host's
// config. Its globals are non-configurable (they can't be deleted), so they
// are emptied in place. The next import of the host's config then creates a
// new federation instance, which fetches and runs every remote's entry again.
function resetModuleFederationGlobals() {
  const federation = federationGlobalThis.__FEDERATION__;

  if (!federation) {
    return;
  }

  for (const instance of federation.__INSTANCES__) {
    for (const remote of instance.options?.remotes ?? []) {
      delete federationGlobalThis[remote.entryGlobalName ?? remote.name];
    }

    instance.moduleCache?.forEach((cachedModule) => {
      const entryGlobalName = cachedModule?.remoteInfo?.entryGlobalName;

      if (entryGlobalName) {
        delete federationGlobalThis[entryGlobalName];
      }
    });
    instance.moduleCache?.clear();
  }

  federation.__INSTANCES__ = [];
  federation.__GLOBAL_PLUGIN__ = [];
  federation.__SHARE__ = {};
  federation.__MANIFEST_LOADING__ = {};
  federation.moduleInfo = {};
  federation.__PRELOADED_ASSETS__?.clear();

  const loadingRemoteEntries =
    federationGlobalThis.__GLOBAL_LOADING_REMOTE_ENTRY__ ?? {};

  for (const key of Object.keys(loadingRemoteEntries)) {
    delete loadingRemoteEntries[key];
  }
}

const remoteEntryVersionByUrl = new Map<string, string>();
let lastRemoteCheckAt = 0;
let remoteCheck: Promise<string[]> | null = null;

// The remotes whose entry changed since the last check (and records the
// current versions, so a first check only takes note).
async function findRebuiltRemotes(): Promise<string[]> {
  const rebuiltRemoteNames: string[] = [];

  await Promise.all(
    [...listRemoteEntryUrls()].map(async ([remoteName, url]) => {
      const version = await fetchRemoteEntryVersion(url);

      if (!version) {
        return;
      }

      const previousVersion = remoteEntryVersionByUrl.get(url);
      remoteEntryVersionByUrl.set(url, version);

      if (previousVersion && previousVersion !== version) {
        rebuiltRemoteNames.push(remoteName);
      }
    }),
  );

  return rebuiltRemoteNames;
}

/**
 * Whether a remote was rebuilt since the last call. When one was, Module
 * Federation's globals are already reset: re-import the host's config next.
 * Concurrent callers share one check.
 */
async function haveRemotesBeenRebuilt(): Promise<boolean> {
  if (!remoteCheck) {
    if (Date.now() - lastRemoteCheckAt < REMOTE_CHECK__MIN_INTERVAL_MS) {
      return false;
    }

    lastRemoteCheckAt = Date.now();
    remoteCheck = findRebuiltRemotes().finally(() => {
      remoteCheck = null;
    });
  }

  const rebuiltRemoteNames = await remoteCheck;

  if (!rebuiltRemoteNames.length) {
    return false;
  }

  // NOTE: concurrent callers all see the same list; reset only once
  if (federationGlobalThis.__FEDERATION__?.__INSTANCES__.length) {
    console.info(
      `[mainset cli][ssr-server] remote ${rebuiltRemoteNames.map((name) => `"${name}"`).join(', ')} rebuilt, reloading it`,
    );
    resetModuleFederationGlobals();
  }

  return true;
}

/** Notes the remotes' current versions, so the first change after startup is caught. */
async function recordRemoteVersions(): Promise<void> {
  lastRemoteCheckAt = Date.now();
  await findRebuiltRemotes();
}

export { haveRemotesBeenRebuilt, recordRemoteVersions };
