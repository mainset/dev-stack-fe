// The workflow that publishes to npm: which of its jobs may do what, and what its scripts let
// through. They run here one after another, with stand-ins for GitHub and for npm's registry.
import { afterEach, beforeEach, describe, expect, it } from '@mainset/cli/test';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const WORKFLOW = readFileSync(
  join(
    import.meta.dirname,
    '../../.github/workflows/publish-selected-package.yml',
  ),
  'utf8',
)
  // Without the comments, which speak of what isn't there
  .replace(/^ *#.*\n/gmu, '');

const [HEAD = '', AFTER_JOBS = ''] = WORKFLOW.split(/^jobs:\n/mu);
const JOBS = AFTER_JOBS.split(/^(?= {2}[\w-]+:\n)/mu);
const PUBLISHING = JOBS.find((job) => job.includes('id-token: write'))!;
const STEPS = PUBLISHING.split(/^(?= {6}- )/mu).slice(1);

const PACKAGE = '@mainset/one';
const VERSION = '1.2.3';

let dir: string;

const write = (path: string, text: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};

const manifest = (name: string, version: string, more = {}) =>
  JSON.stringify({ name, version, ...more });

/** The file `check` hands over, with these files in it */
function handOver(files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) write(`file/${path}`, text);
  mkdirSync(join(dir, 'temp/package'), { recursive: true });
  execFileSync('tar', [
    '-czf',
    join(dir, 'temp/package/package.tgz'),
    '-C',
    join(dir, 'file'),
    ...Object.keys(files),
  ]);
}

const program = (name: string, script: string) => {
  write(`bin/${name}`, `#!/bin/bash\n${script}\n`);
  chmodSync(join(dir, 'bin', name), 0o755);
};

/** What GitHub would put in the place of an expression */
const VALUES: Record<string, string> = {
  'inputs.package': PACKAGE,
  'github.event.repository.default_branch': 'main',
  'github.token': 'token',
};
const envIn = (text: string, indent: string) =>
  Object.fromEntries(
    [
      ...(
        new RegExp(`^${indent}env:\\n((?:${indent}  .*\\n)+)`, 'mu').exec(
          text,
        )?.[1] ?? ''
      ).matchAll(/^ +(\w+): \$\{\{ (.+) \}\}$/gmu),
    ].map(([, name, value]) => [name!, VALUES[value!]!]),
  );

/** Runs the job's scripts as GitHub does, up to the first that fails */
function publish({
  branch = 'main',
  ...env
}: { branch?: string; ON_NPM?: string; NPM_REFUSES?: string } = {}) {
  const envFile = join(dir, 'env');
  writeFileSync(envFile, '');
  let output = '';
  let failed = false;

  for (const step of STEPS) {
    const script = /^ {8}run: (?:\|\n((?: {10}.*\n|\n)+)|(.+)\n)/mu.exec(step);
    if (!script || failed) continue;

    const run = spawnSync('bash', ['-e', '-c', (script[1] ?? script[2])!], {
      cwd: join(dir, 'repository'),
      encoding: 'utf8',
      env: {
        // !IMPORTANT: the stand-ins and the system's own programs, no login and no way to the
        // registry: whatever the workflow says, a test never publishes
        PATH: `${join(dir, 'bin')}:/usr/bin:/bin`,
        HOME: dir,
        RUNNER_TEMP: join(dir, 'temp'),
        GITHUB_ENV: envFile,
        GITHUB_REF_NAME: branch,
        GITHUB_SHA: 'c0ffee',
        ASKED: join(dir, 'asked'),
        NODE: process.execPath,
        NPM: join(dirname(process.execPath), 'npm'),
        ...env,
        ...envIn(PUBLISHING, '    '),
        ...Object.fromEntries(
          readFileSync(envFile, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((line) => line.split(/=(.*)/su) as [string, string]),
        ),
        ...envIn(step, '        '),
      },
    });
    output += run.stdout + run.stderr;
    failed = run.status !== 0;
  }

  return {
    failed,
    output,
    asked: readFileSync(join(dir, 'asked'), 'utf8').trim().split('\n'),
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'publish-'));
  write('asked', '');
  write('.npmrc', 'registry=http://127.0.0.1:9/\n');
  write('repository/packages/one/package.json', manifest(PACKAGE, VERSION));
  write(
    'repository/packages/two/package.json',
    manifest('@mainset/two', '9.0.0'),
  );
  handOver({ 'package/package.json': manifest(PACKAGE, VERSION) });

  // NOTE: npm itself reads the file, as it does when it publishes
  program(
    'npm',
    `case "$1" in
  root) exec "$NODE" "$NPM" "$@" ;;
  view) [ "$2" = "\${ON_NPM:-}" ] ;;
  *) echo "npm $*" >> "$ASKED"; [ -z "\${NPM_REFUSES:-}" ] ;;
esac`,
  );
  program('node', 'exec "$NODE" "$@"');
  for (const name of ['pnpm', 'npx', 'curl'])
    program(name, `echo "${name} has no place here" >&2; exit 1`);
  program('gh', 'echo "gh $*" >> "$ASKED"');
  program('git', 'echo "feat: something new"');
});

afterEach(() => rmSync(dir, { recursive: true }));

describe('the jobs', () => {
  it('runs the code of packages only where nothing can be published', () => {
    const others = JOBS.filter((job) => job !== PUBLISHING);
    expect(HEAD).toMatch(/^permissions:\n {2}contents: read\n\n/mu);
    expect(others.length).toBeGreaterThan(0);
    for (const job of others)
      expect(job).not.toMatch(
        /permissions:|environment:|\bsecrets\b|github\.token/u,
      );
  });

  it('installs, builds and restores nothing where it can', () => {
    expect(
      [...PUBLISHING.matchAll(/uses: (.+?)@[0-9a-f]{40} /gu)].map(
        ([, name]) => name,
      ),
    ).toEqual([
      'actions/checkout',
      'actions/download-artifact',
      'actions/setup-node',
    ]);
    expect(PUBLISHING.match(/uses: /gu)).toHaveLength(3);
    expect(PUBLISHING).toMatch(/^ +package-manager-cache: false$/mu);
    expect(PUBLISHING).not.toMatch(
      /\bpnpm\b|\bnpx\b|\byarn\b|\btar\b|\bunzip\b/u,
    );
    // Its own few lines, and nothing out of the file.
    expect(PUBLISHING.match(/\bnode .*/gu)).toEqual(["node --eval '"]);
    expect(
      [...PUBLISHING.matchAll(/\bnpm (\S+)/gu)].map(([, command]) => command),
    ).toEqual(['root', 'view', 'publish']);
  });

  it('takes no dependency from a cache where the file is made', () => {
    const actions = [...WORKFLOW.matchAll(/uses: \.\/(.+)/gu)].map(
      ([, folder]) =>
        readFileSync(
          join(import.meta.dirname, '../..', folder!, 'action.yml'),
          'utf8',
        ),
    );
    expect(actions.length).toBeGreaterThan(0);
    for (const text of [WORKFLOW, ...actions])
      expect(text).not.toMatch(/actions\/cache|\bcache: (?!false)/u);
  });
});

describe('the job that publishes', () => {
  it('publishes the file it was given, and then makes the release', () => {
    const { failed, output, asked } = publish();
    expect(failed, output).toBe(false);
    expect(asked).toEqual([
      `npm publish ${dir}/temp/package/package.tgz --registry https://registry.npmjs.org/ --tag latest --access public --ignore-scripts`,
      expect.stringMatching(
        /^gh release create @mainset\/one@1\.2\.3 .*--target c0ffee --latest$/u,
      ),
    ]);
  });

  it('publishes a release candidate from another branch under its own tag', () => {
    write(
      'repository/packages/one/package.json',
      manifest(PACKAGE, '1.3.0-rc.1'),
    );
    handOver({ 'package/package.json': manifest(PACKAGE, '1.3.0-rc.1') });
    const { failed, output, asked } = publish({ branch: 'feat/new' });
    expect(failed, output).toBe(false);
    expect(asked[0]).toContain(' --tag next ');
    expect(asked[1]).toMatch(/ --prerelease$/u);
  });

  it('refuses a version from another branch that is no release candidate', () => {
    const { failed, asked } = publish({ branch: 'feat/new' });
    expect(failed).toBe(true);
    expect(asked).toEqual(['']);
  });

  it('refuses a version that is on npm', () => {
    const { failed, asked } = publish({ ON_NPM: `${PACKAGE}@${VERSION}` });
    expect(failed).toBe(true);
    expect(asked).toEqual(['']);
  });

  it.each([
    [
      'another package',
      { 'package/package.json': manifest('@mainset/two', VERSION) },
    ],
    ['another version', { 'package/package.json': manifest(PACKAGE, '1.2.4') }],
    [
      // npm takes the last one, whatever its folder is called
      'another package behind the right one',
      {
        'package/package.json': manifest(PACKAGE, VERSION),
        'x/package.json': manifest('@mainset/two', '9.0.1'),
      },
    ],
    [
      // npm takes any setting of its own from there: through this proxy, the right to publish
      // all of our packages would go to whoever runs it
      'the right one, with settings for npm',
      {
        'package/package.json': manifest(PACKAGE, VERSION, {
          publishConfig: {
            'https-proxy': 'http://proxy.invalid',
            'strict-ssl': false,
          },
        }),
      },
    ],
    [
      'the right one, with settings for npm behind it',
      {
        'package/package.json': manifest(PACKAGE, VERSION),
        'x/package.json': manifest(PACKAGE, VERSION, { publishConfig: {} }),
      },
    ],
    [
      // … and this one wins over `--tag`
      'the right one, with a tag of its own',
      {
        'package/package.json': manifest(PACKAGE, VERSION, { tag: 'latest' }),
      },
    ],
    ['no package', { 'package/README.md': 'Hello' }],
  ])('refuses a file that is %s', (_, files) => {
    handOver(files);
    const { failed, asked } = publish();
    expect(failed).toBe(true);
    expect(asked).toEqual(['']);
  });

  it('refuses a package the commit has not', () => {
    write(
      'repository/packages/one/package.json',
      manifest('@mainset/three', VERSION),
    );
    const { failed, asked } = publish();
    expect(failed).toBe(true);
    expect(asked).toEqual(['']);
  });

  it('makes no release of what npm did not take', () => {
    const { failed, asked } = publish({ NPM_REFUSES: 'yes' });
    expect(failed).toBe(true);
    expect(asked).toHaveLength(1);
  });
});
