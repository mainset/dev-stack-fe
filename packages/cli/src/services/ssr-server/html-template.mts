// The page an SSR app answers with: the HTML file its build wrote, filled in
// for one request. For `config/ssr-server.config.mts`, which is bundled into the
// app's server: nothing here may need the rest of the CLI.
import fs from 'fs';
import path from 'path';

import { runtimePathById } from '../../runtime/path.mjs';

/** The build's HTML file: `dist/public/server.html`, or the one at {filePath}. */
const readHtmlTemplate = (
  filePath = path.join(runtimePathById.dist, 'public', 'server.html'),
) => fs.promises.readFile(filePath, 'utf8');

interface HtmlTemplateContent {
  /** The `id` of the element the app renders into, empty in the template. */
  rootId: string;
  /** What the app rendered: the element's content. */
  html: string;
  /** Tags to add at the end of `<head>`, as they are: escape what users wrote. */
  headTags?: string[];
}

const EMPTY_ELEMENT__REGEX =
  /(<([a-z][a-z\d-]*)\b[^>]*?\sid=["']?([^"'\s>]+)["']?[^>]*>)\s*(<\/\2>)/giu;

/**
 * {template} with the app's HTML in its root element. It throws when the
 * template has no such element: the page would reach the browser empty.
 */
function renderHtmlTemplate(
  template: string,
  { rootId, html, headTags = [] }: HtmlTemplateContent,
) {
  const headEndIndex = template.search(/<\/head>/iu);

  if (headTags.length > 0 && headEndIndex === -1) {
    throw new Error('The HTML template has no </head> to add the tags before.');
  }

  const templateWithHeadTags =
    headTags.length > 0
      ? `${template.slice(0, headEndIndex)}${headTags.join('\n')}\n${template.slice(headEndIndex)}`
      : template;

  let isFilled = false;

  // NOTE: a function, never a replacement string: `$&` or `$'` in the markup (a
  // price, a code sample) would become pieces of the template
  const page = templateWithHeadTags.replace(
    EMPTY_ELEMENT__REGEX,
    (element, openingTag: string, _tagName, id: string, closingTag: string) => {
      if (id !== rootId || isFilled) {
        return element;
      }

      isFilled = true;

      return `${openingTag}${html}${closingTag}`;
    },
  );

  if (!isFilled) {
    throw new Error(
      `The HTML template has no empty element with the id "${rootId}".`,
    );
  }

  return page;
}

export { readHtmlTemplate, renderHtmlTemplate };
export type { HtmlTemplateContent };
