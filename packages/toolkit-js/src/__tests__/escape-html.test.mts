import { describe, expect, it } from '@mainset/cli/test';

import { escapeHtml } from '../escape-html.mjs';

describe('escapeHtml', () => {
  it('leaves nothing a browser reads as markup', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&#60;a href=&#34;x&#34; title=&#39;y&#39;&#62;&#38;&#60;/a&#62;',
    );
  });

  it('leaves other text as it is', () => {
    expect(escapeHtml('Привіт, $& 1/2')).toBe('Привіт, $&#38; 1/2');
  });
});
