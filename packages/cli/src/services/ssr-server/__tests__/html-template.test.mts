import { describe, expect, it } from '@mainset/cli/test';

import { renderHtmlTemplate } from '../html-template.mjs';

const TEMPLATE =
  '<html><head><title>App</title></head><body><div id="dialogs"></div><div id="app"></div></body></html>';

describe('renderHtmlTemplate', () => {
  it('puts the HTML into the element with the id', () => {
    expect(
      renderHtmlTemplate(TEMPLATE, { rootId: 'app', html: '<p>page</p>' }),
    ).toBe(
      '<html><head><title>App</title></head><body><div id="dialogs"></div><div id="app"><p>page</p></div></body></html>',
    );
  });

  it.each(["$& $' $` $1", '<div id="app"></div>'])(
    'leaves the markup as it is: %s',
    (html) => {
      const page = renderHtmlTemplate(TEMPLATE, { rootId: 'app', html });

      expect(page).toBe(
        TEMPLATE.split('<div id="app">').join(`<div id="app">${html}`),
      );
    },
  );

  it.each([
    ['<main class="page" id="app">\n</main>', '<main class="page" id="app">'],
    ['<div id=app></div>', '<div id=app>'],
    ["<div data-id='1' id='app' lang='en'></div>", "id='app' lang='en'>"],
  ])('finds the element however it is written: %s', (element, expected) => {
    expect(
      renderHtmlTemplate(element, { rootId: 'app', html: 'page' }),
    ).toContain(`${expected}page</`);
  });

  it('adds tags to the end of the head', () => {
    const page = renderHtmlTemplate(TEMPLATE, {
      rootId: 'app',
      html: '',
      headTags: ['<meta name="price" content="$&">', '<link rel="icon">'],
    });

    expect(page).toContain(
      '<title>App</title><meta name="price" content="$&">\n<link rel="icon">\n</head>',
    );
  });

  it('refuses a template it cannot fill in', () => {
    expect(() =>
      renderHtmlTemplate(TEMPLATE, { rootId: 'root', html: '' }),
    ).toThrow('no empty element with the id "root"');
    expect(() =>
      renderHtmlTemplate('<div id="app"></div>', {
        rootId: 'app',
        html: '',
        headTags: ['<meta>'],
      }),
    ).toThrow('no </head>');
  });
});
