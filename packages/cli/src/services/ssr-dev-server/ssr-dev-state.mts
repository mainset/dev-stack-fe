// The dev server's decisions, as plain functions of its state: which builds a
// render process serves, when to start one, what to do once one exits, and
// what browsers are told. No processes, no network: ssr-dev-server.mts does
// those, and asks these.
import type {
  SSRDevBuildEvent,
  SSRDevInspectAddress,
  SSRDevServerEvent,
} from './ssr-dev-protocol.mjs';
import type { UpstreamBuild } from './upstream-builds.mjs';

// NOTE: a render process that exits sooner than this after it started is not
// started again for the same build: it would likely exit again, in a loop (an
// error as the app starts, an unhandled rejection). The next build starts one.
const CRASH__MIN_UPTIME_MS = 10_000;

const DEFAULT_INSPECT_ADDRESS: SSRDevInspectAddress = {
  host: '127.0.0.1',
  port: 9229,
};

/** A build its render process failed with: not started again until another build. */
interface FailedStart {
  buildKey: string;
  message: string;
}

interface SSRDevState {
  /** This app's compilation. */
  ownBuild: SSRDevBuildEvent;
  /** The dev servers this app's code loads at runtime. */
  upstreams: readonly UpstreamBuild[];
  /** The generation of the render process that serves; `null`: none does. */
  activeGeneration: string | null;
  /** The builds the serving render process is for. */
  activeBuildKey: string | null;
  /** The builds a render process is being started for. */
  startingBuildKey: string | null;
  failedStart: FailedStart | null;
}

// NOTE: what a render process would be started for now; `null` while this
// app's build isn't done (a failed build keeps the running one), or while an
// upstream rebuilds or is likely starting (an app may load it as it starts).
// One that stays unreachable is waited for a while only (see
// upstream-builds.mts): the app starts without it, and again once it has
// built. Two apps that follow each other wait that long, never for good.
function computeBuildKey({
  ownBuild,
  upstreams,
}: Pick<SSRDevState, 'ownBuild' | 'upstreams'>): string | null {
  if (
    ownBuild.phase !== 'built' ||
    upstreams.some(
      ({ phase }) => phase === 'building' || phase === 'connecting',
    )
  ) {
    return null;
  }

  return [
    ownBuild.hash,
    ...upstreams.map(({ builtHash }) => builtHash ?? 'none'),
  ].join('+');
}

/** The builds to start a render process for now, or `null`: none is due. */
function buildKeyToStart(state: SSRDevState): string | null {
  const buildKey = computeBuildKey(state);

  if (
    !buildKey ||
    // NOTE: one start at a time; once it settles, the latest build is
    // compared again
    state.startingBuildKey !== null ||
    buildKey === state.activeBuildKey ||
    buildKey === state.failedStart?.buildKey
  ) {
    return null;
  }

  return buildKey;
}

/**
 * A render process that just started serving: whether it still should. A
 * newer build finished while it started: it is skipped, unless nothing else
 * serves.
 */
function isStartedProcessCurrent(
  state: SSRDevState,
  startedBuildKey: string,
): boolean {
  const latestBuildKey = computeBuildKey(state);

  return (
    state.activeGeneration === null ||
    latestBuildKey === null ||
    latestBuildKey === startedBuildKey
  );
}

/** After a render process crashed: start it again, or wait for another build. */
function decideAfterCrash(
  uptimeMs: number,
  minUptimeMs = CRASH__MIN_UPTIME_MS,
): 'restart' | 'fail' {
  return uptimeMs < minUptimeMs ? 'fail' : 'restart';
}

// NOTE: why a render process failed may be an upstream it loads as it
// starts, and no build of it yet: it starts again once there is one
function describeStartRetry(upstreams: readonly UpstreamBuild[]): string {
  const unbuilt = upstreams
    .filter(({ builtHash }) => builtHash === null)
    .map(({ name }) => `"${name}"`);

  return unbuilt.length
    ? `It starts again with the next build, or once ${unbuilt.join(', ')} has built (its dev server isn't reachable yet).`
    : 'It starts again with the next build.';
}

/** What browsers are told: the `server` event. */
function describeServer(state: SSRDevState): SSRDevServerEvent {
  const { ownBuild, upstreams, activeGeneration: generation } = state;

  if (ownBuild.phase === 'failed') {
    return { phase: 'failed', generation, message: ownBuild.message };
  }

  const isBuilding =
    ownBuild.phase === 'building' ||
    // NOTE: an upstream that rebuilds, or whose dev server is likely
    // starting (see upstream-builds.mts)
    upstreams.some(
      ({ phase }) => phase === 'building' || phase === 'connecting',
    ) ||
    state.startingBuildKey !== null ||
    // NOTE: nothing serves, and nothing failed: one is about to start
    (generation === null && state.failedStart === null);

  if (isBuilding) {
    return { phase: 'building', generation };
  }

  if (state.failedStart !== null) {
    return { phase: 'failed', generation, message: state.failedStart.message };
  }

  const failedUpstream = upstreams.find(({ phase }) => phase === 'failed');

  if (failedUpstream) {
    return {
      phase: 'failed',
      generation,
      message: `"${failedUpstream.name}" failed to build (its previous build is still used): ${failedUpstream.message ?? 'see its terminal'}`,
    };
  }

  const unavailableUpstream = upstreams.find(
    ({ phase }) => phase === 'unavailable',
  );

  if (unavailableUpstream) {
    return {
      phase: 'failed',
      generation,
      message: `The dev server of "${unavailableUpstream.name}" is not reachable: what this app loads from it fails until it runs.`,
    };
  }

  return { phase: 'ready', generation };
}

// `node --inspect`'s forms: `port`, `host:port`, `[ipv6]:port`; `true`: the
// default address, `false` or none: no inspector.
function parseInspectAddress(
  value: boolean | string | undefined,
): SSRDevInspectAddress | null {
  if (typeof value !== 'string') {
    return value ? DEFAULT_INSPECT_ADDRESS : null;
  }

  const separatorIndex = value.lastIndexOf(':');
  const host =
    separatorIndex === -1
      ? DEFAULT_INSPECT_ADDRESS.host
      : value.slice(0, separatorIndex).replace(/^\[(.*)\]$/u, '$1');
  const portText = value.slice(separatorIndex + 1);
  const port = Number(portText);

  if (!host || !/^\d+$/u.test(portText) || port < 1 || port > 65_535) {
    throw new Error(
      `--inspect expects [host:]port, e.g. 9229 or 0.0.0.0:9229: got "${value}"`,
    );
  }

  return { host, port };
}

export {
  buildKeyToStart,
  computeBuildKey,
  decideAfterCrash,
  describeServer,
  describeStartRetry,
  isStartedProcessCurrent,
  parseInspectAddress,
};
export type { FailedStart, SSRDevState };
