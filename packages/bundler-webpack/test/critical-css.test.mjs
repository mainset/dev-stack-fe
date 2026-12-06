// Run against the build (`pnpm build && pnpm test`): Node's own test runner,
// on the files the package publishes.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  extractCriticalCss,
  inlineCriticalCss,
} from '../dist/esm/module-federation/ssr-head/index.mjs';

const page = (classNames, extra = '') =>
  `<html><body><div class="${classNames}"${extra}></div></body></html>`;

describe('extractCriticalCss', () => {
  it('keeps the rules of the class names on the page', () => {
    const css = '.a{color:red}.b{color:blue}.a .c{margin:0}.a.b{padding:0}';

    assert.equal(extractCriticalCss([css], page('a')), '.a{color:red}');
    assert.equal(
      extractCriticalCss([css], page('a b')),
      '.a{color:red}.b{color:blue}.a.b{padding:0}',
    );
  });

  it('keeps only the selectors of a list that can match', () => {
    assert.equal(
      extractCriticalCss(['.a,.b,p{color:red}'], page('b')),
      '.b,p{color:red}',
    );
  });

  it('keeps every rule that needs no class name', () => {
    const css =
      ':root{--x:1px}html{margin:var(--x)}[data-theme=dark] p{color:#fff}a:hover{color:red}@font-face{font-family:F;src:url(f.woff2)}';

    assert.equal(extractCriticalCss([css], page('none')), css);
  });

  it('needs one class of :where() / :is(), none of :not()', () => {
    const css =
      ':where(.a,.b){color:red}:is(.c){color:blue}.d:not(.e){color:green}';

    assert.equal(
      extractCriticalCss([css], page('b d')),
      ':where(.a,.b){color:red}.d:not(.e){color:green}',
    );
  });

  it('reads escaped class names', () => {
    const css = '.p--4\\@md{padding:1rem}.p--8\\@md{padding:2rem}';

    assert.equal(
      extractCriticalCss([css], page('p--4@md')),
      '.p--4\\@md{padding:1rem}',
    );
  });

  it('filters the rules of @media and drops it when empty', () => {
    const css = '@media (min-width:40rem){.a{color:red}.b{color:blue}}';

    assert.equal(
      extractCriticalCss([css], page('a')),
      '@media (min-width:40rem){.a{color:red}}',
    );
    assert.equal(extractCriticalCss([css], page('c')), '');
  });

  it('keeps the custom properties the kept rules read, transitively', () => {
    const css =
      ':root{--blue:#00f;--red:#f00;--primary:var(--blue);--unused:var(--red)}.a{color:var(--primary)}.b{color:var(--red)}';

    assert.equal(
      extractCriticalCss([css], page('a')),
      ':root{--blue:#00f;--primary:var(--blue)}.a{color:var(--primary)}',
    );
  });

  it('reads custom properties across stylesheets and from the markup', () => {
    const tokens = ':root{--gap:1rem;--pad:2rem;--other:3rem}';
    const rules = '.a{margin:var(--gap)}';

    assert.equal(
      extractCriticalCss(
        [tokens, rules],
        page('a', ' style="padding:var(--pad)"'),
      ),
      ':root{--gap:1rem;--pad:2rem}.a{margin:var(--gap)}',
    );
  });

  it('keeps the @keyframes the kept rules animate with', () => {
    const css =
      '@keyframes spin{to{transform:rotate(1turn)}}@keyframes fade{to{opacity:0}}@keyframes pulse{to{opacity:.5}}:root{--motion:pulse 1s}.a{animation:spin 1s linear}.b{animation:var(--motion)}';

    assert.equal(
      extractCriticalCss([css], page('a')),
      '@keyframes spin{to{transform:rotate(1turn)}}.a{animation:spin 1s linear}',
    );
    assert.match(extractCriticalCss([css], page('b')), /@keyframes pulse/u);
  });

  it('keeps !important', () => {
    assert.equal(
      extractCriticalCss(['.a{color:red !important}'], page('a')),
      '.a{color:red!important}',
    );
  });
});

describe('inlineCriticalCss', () => {
  const html = [
    '<html><head>',
    '<style data-href="https://cdn/a.css">.a{color:red}.x{color:blue}</style>',
    '<style data-href="https://cdn/b.css">.b{color:green}.y{color:$&}</style>',
    '</head><body><div class="a b">$& $\'</div></body></html>',
  ].join('');

  it('inlines the critical CSS and links the whole stylesheets after the markup', () => {
    assert.equal(
      inlineCriticalCss(html),
      [
        '<html><head>',
        '<style>.a{color:red}.b{color:green}</style>',
        '</head><body><div class="a b">$& $\'</div>',
        '<link rel="stylesheet" href="https://cdn/a.css" />',
        '<link rel="stylesheet" href="https://cdn/b.css" />',
        '</body></html>',
      ].join(''),
    );
  });

  it('leaves the critical <style> without data-href (webpack would not load the file)', () => {
    assert.doesNotMatch(inlineCriticalCss(html), /<style[^>]*data-href/u);
  });

  it('keeps <style> elements of the page that are not stylesheets', () => {
    const themed = html.replace(
      '</head>',
      '<style nonce="n">:root{--c:red}</style></head>',
    );

    assert.match(
      inlineCriticalCss(themed),
      /<style nonce="n">:root\{--c:red\}<\/style>/u,
    );
  });

  it('returns a page without inlined stylesheets as it is', () => {
    const plain = '<html><head></head><body><p class="a"></p></body></html>';

    assert.equal(inlineCriticalCss(plain), plain);
  });

  it('never ends the <style> element early', () => {
    const tricky =
      '<html><head><style data-href="/a.css">.a::after{content:"<\\/style>"}</style></head><body><i class="a"></i></body></html>';

    assert.match(
      inlineCriticalCss(tricky),
      /<style>\.a::after\{content:"<\\\/style>"\}<\/style>/u,
    );
  });
});
