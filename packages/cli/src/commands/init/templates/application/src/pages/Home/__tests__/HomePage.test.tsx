import { describe, expect, it } from '@mainset/cli/test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { HomePage } from '../HomePage';

describe('HomePage', () => {
  it('greets, and shows no IP address before the API answers', () => {
    const html = renderToStaticMarkup(<HomePage />);

    expect(html).toContain('<h1>Hello world</h1>');
    expect(html).toContain('class="home-page__welcome-section"');
    expect(html).toContain('Your IP is: ...');
  });
});
