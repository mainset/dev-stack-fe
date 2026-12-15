// Run against the build (`pnpm build && pnpm test`): Node's own test runner,
// on the files the package publishes.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildKeyToStart,
  computeBuildKey,
  decideAfterCrash,
  describeServer,
  describeStartRetry,
  isStartedProcessCurrent,
  parseInspectAddress,
} from '../dist/esm/services/ssr-dev-server/ssr-dev-state.mjs';

const built = (hash) => ({ phase: 'built', hash });

const upstream = (phase, builtHash = null, extra = {}) => ({
  name: 'landing',
  phase,
  builtHash,
  ...extra,
});

/** A dev server serving generation `g1` for build `h1`, nothing else going on. */
const state = (overrides = {}) => ({
  ownBuild: built('h1'),
  upstreams: [],
  activeGeneration: 'g1',
  activeBuildKey: 'h1',
  startingBuildKey: null,
  failedStart: null,
  ...overrides,
});

describe('computeBuildKey', () => {
  it('is the hash of the own build, once it is built', () => {
    assert.equal(computeBuildKey(state()), 'h1');
    assert.equal(
      computeBuildKey(state({ ownBuild: { phase: 'building' } })),
      null,
    );
    assert.equal(
      computeBuildKey(state({ ownBuild: { phase: 'failed', message: 'x' } })),
      null,
    );
  });

  it("adds each upstream's last build", () => {
    assert.equal(
      computeBuildKey(state({ upstreams: [upstream('built', 'u1')] })),
      'h1+u1',
    );
    // NOTE: a failed rebuild keeps serving the previous one
    assert.equal(
      computeBuildKey(state({ upstreams: [upstream('failed', 'u1')] })),
      'h1+u1',
    );
    assert.equal(
      computeBuildKey(state({ upstreams: [upstream('static', 'static')] })),
      'h1+static',
    );
  });

  it('waits while an upstream rebuilds or its dev server is likely starting', () => {
    assert.equal(
      computeBuildKey(state({ upstreams: [upstream('building', 'u1')] })),
      null,
    );
    assert.equal(
      computeBuildKey(state({ upstreams: [upstream('connecting')] })),
      null,
    );
  });

  it('does not wait for an upstream that stays unreachable (apps following each other never deadlock)', () => {
    assert.equal(
      computeBuildKey(state({ upstreams: [upstream('unavailable')] })),
      'h1+none',
    );
  });
});

describe('buildKeyToStart', () => {
  it('starts a render process for builds nothing serves yet', () => {
    assert.equal(buildKeyToStart(state({ ownBuild: built('h2') })), 'h2');
    assert.equal(
      buildKeyToStart(state({ activeGeneration: null, activeBuildKey: null })),
      'h1',
    );
  });

  it('starts none for the builds already served', () => {
    assert.equal(buildKeyToStart(state()), null);
  });

  it('starts one at a time', () => {
    assert.equal(
      buildKeyToStart(state({ ownBuild: built('h3'), startingBuildKey: 'h2' })),
      null,
    );
  });

  it('starts none again for builds a render process failed with, but does for the next', () => {
    const failedStart = { buildKey: 'h2', message: 'exited' };

    assert.equal(
      buildKeyToStart(state({ ownBuild: built('h2'), failedStart })),
      null,
    );
    assert.equal(
      buildKeyToStart(state({ ownBuild: built('h3'), failedStart })),
      'h3',
    );
  });

  it('starts once an unreachable upstream has built', () => {
    const before = state({
      upstreams: [upstream('unavailable')],
      activeBuildKey: 'h1+none',
    });

    assert.equal(buildKeyToStart(before), null);
    assert.equal(
      buildKeyToStart({ ...before, upstreams: [upstream('built', 'u1')] }),
      'h1+u1',
    );
  });
});

describe('isStartedProcessCurrent', () => {
  it('keeps a render process whose builds are still the latest', () => {
    assert.equal(
      isStartedProcessCurrent(state({ ownBuild: built('h2') }), 'h2'),
      true,
    );
  });

  it('skips one a newer build replaced while it started', () => {
    assert.equal(
      isStartedProcessCurrent(state({ ownBuild: built('h3') }), 'h2'),
      false,
    );
  });

  it('keeps it anyway when nothing else serves, or while the next build runs', () => {
    assert.equal(
      isStartedProcessCurrent(
        state({ ownBuild: built('h3'), activeGeneration: null }),
        'h2',
      ),
      true,
    );
    assert.equal(
      isStartedProcessCurrent(state({ ownBuild: { phase: 'building' } }), 'h2'),
      true,
    );
  });
});

describe('decideAfterCrash', () => {
  it('waits for another build when it exited soon after it started (no crash loop)', () => {
    assert.equal(decideAfterCrash(0), 'fail');
    assert.equal(decideAfterCrash(9_999), 'fail');
  });

  it('starts it again when it ran for a while', () => {
    assert.equal(decideAfterCrash(10_000), 'restart');
    assert.equal(decideAfterCrash(50, 50), 'restart');
  });
});

describe('describeStartRetry', () => {
  it('names the upstreams that have not built yet', () => {
    assert.match(
      describeStartRetry([
        upstream('unavailable'),
        upstream('built', 'u1', { name: 'docs' }),
      ]),
      /once "landing" has built/u,
    );
  });

  it('says the next build otherwise', () => {
    assert.equal(
      describeStartRetry([upstream('built', 'u1')]),
      'It starts again with the next build.',
    );
  });
});

describe('describeServer', () => {
  it('is ready when everything is built and served', () => {
    assert.deepEqual(describeServer(state()), {
      phase: 'ready',
      generation: 'g1',
    });
  });

  it("reports the own build's error, and keeps the generation served", () => {
    assert.deepEqual(
      describeServer(
        state({ ownBuild: { phase: 'failed', message: 'Syntax error' } }),
      ),
      { phase: 'failed', generation: 'g1', message: 'Syntax error' },
    );
  });

  it('is building while anything it serves is being rebuilt or started', () => {
    const building = [
      state({ ownBuild: { phase: 'building' } }),
      state({ upstreams: [upstream('building', 'u1')] }),
      state({ upstreams: [upstream('connecting')] }),
      state({ startingBuildKey: 'h2' }),
      state({ activeGeneration: null, activeBuildKey: null }),
    ];

    building.forEach((serverState) =>
      assert.equal(describeServer(serverState).phase, 'building'),
    );
  });

  it('reports a render process that failed to start', () => {
    assert.deepEqual(
      describeServer(
        state({
          activeGeneration: null,
          activeBuildKey: null,
          failedStart: { buildKey: 'h1', message: 'It exited.' },
        }),
      ),
      { phase: 'failed', generation: null, message: 'It exited.' },
    );
  });

  it('reports an upstream that failed to build, or is not reachable', () => {
    const failed = describeServer(
      state({ upstreams: [upstream('failed', 'u1', { message: 'Oops' })] }),
    );
    const unavailable = describeServer(
      state({ upstreams: [upstream('unavailable')] }),
    );

    assert.equal(failed.phase, 'failed');
    assert.match(failed.message, /"landing" failed to build .*Oops/u);
    assert.equal(unavailable.phase, 'failed');
    assert.match(unavailable.message, /"landing" is not reachable/u);
  });
});

describe('parseInspectAddress', () => {
  it('is no inspector unless asked for', () => {
    assert.equal(parseInspectAddress(undefined), null);
    assert.equal(parseInspectAddress(false), null);
  });

  it("reads node --inspect's forms", () => {
    assert.deepEqual(parseInspectAddress(true), {
      host: '127.0.0.1',
      port: 9229,
    });
    assert.deepEqual(parseInspectAddress('9230'), {
      host: '127.0.0.1',
      port: 9230,
    });
    assert.deepEqual(parseInspectAddress('0.0.0.0:9230'), {
      host: '0.0.0.0',
      port: 9230,
    });
    assert.deepEqual(parseInspectAddress('[::1]:9230'), {
      host: '::1',
      port: 9230,
    });
  });

  it('rejects anything else', () => {
    ['abc', 'localhost:', ':9229', '0', '70000', '9229.5'].forEach((value) =>
      assert.throws(() => parseInspectAddress(value), /--inspect expects/u),
    );
  });
});
