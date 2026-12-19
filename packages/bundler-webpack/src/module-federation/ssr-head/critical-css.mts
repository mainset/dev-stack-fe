import postcss, {
  type AtRule,
  type ChildNode,
  type Container,
  type Declaration,
  type Rule,
} from 'postcss';
import selectorParser from 'postcss-selector-parser';

// ----- The index: each stylesheet parsed once -----

// Whether a selector can match a page that uses these class names: false only
// when it certainly can't (a class it requires is on no element of the page).
type SelectorMatcher = (classNames: ReadonlySet<string>) => boolean;

type IndexedDeclaration = {
  // `prop:value[!important]`, as it is written to the critical stylesheet.
  text: string;
  // Set for a custom property (`--name`): kept only when something kept reads it.
  customProperty?: string | undefined;
  // The custom properties its value reads (`var(--name)`).
  reads: string[];
  // The words of its value — for an `animation`, the @keyframes it may use.
  isAnimation: boolean;
  value: string;
};

type IndexedRule = {
  kind: 'rule';
  selectors: { text: string; matches: SelectorMatcher }[];
  declarations: IndexedDeclaration[];
  // A rule with anything but declarations in it (nested rules): kept whole,
  // as written, when one of its selectors matches.
  text?: string | undefined;
};

// @media, @supports…: a group of rules, filtered like the stylesheet itself.
type IndexedGroup = {
  kind: 'group';
  prelude: string;
  children: IndexedNode[];
};

type IndexedKeyframes = { kind: 'keyframes'; name: string; text: string };

// Anything else (@font-face, @page…): kept as written.
type IndexedRaw = { kind: 'raw'; text: string };

type IndexedNode = IndexedRule | IndexedGroup | IndexedKeyframes | IndexedRaw;

const MATCHES_ANY_PAGE: SelectorMatcher = () => true;

// Pseudo-classes whose argument is a selector list the element must match:
// `:where(.a, .b)` needs one of `.a`, `.b`. Any other pseudo with a selector
// in it (`:not(.a)`, `:nth-child(2 of .a)`) can match without that class, so
// its classes are never required.
const MATCHES_ONE_OF_PSEUDOS = new Set([
  ':is',
  ':where',
  ':matches',
  ':-webkit-any',
  ':-moz-any',
]);

const compileSelector = (
  selector: selectorParser.Selector,
): SelectorMatcher => {
  const requiredClassNames: string[] = [];
  const requiredOneOf: SelectorMatcher[] = [];

  selector.each((node) => {
    if (node.type === 'class') {
      // NOTE: `value` is unescaped: `.ms-p--4\@md` is the class `ms-p--4@md`.
      requiredClassNames.push(node.value);
    } else if (
      node.type === 'pseudo' &&
      MATCHES_ONE_OF_PSEUDOS.has(node.value.toLowerCase()) &&
      node.nodes.length > 0
    ) {
      requiredOneOf.push(compileSelectorList(node.nodes));
    }
  });

  if (requiredClassNames.length === 0 && requiredOneOf.length === 0) {
    return MATCHES_ANY_PAGE;
  }

  return (classNames) =>
    requiredClassNames.every((className) => classNames.has(className)) &&
    requiredOneOf.every((matches) => matches(classNames));
};

const compileSelectorList = (
  selectors: selectorParser.Selector[],
): SelectorMatcher => {
  const matchers = selectors.map(compileSelector);

  return matchers.includes(MATCHES_ANY_PAGE)
    ? MATCHES_ANY_PAGE
    : (classNames) => matchers.some((matches) => matches(classNames));
};

const parseSelector = (selector: string): SelectorMatcher => {
  try {
    return compileSelectorList(selectorParser().astSync(selector).nodes);
  } catch {
    // NOTE: a selector this parser can't read is kept: a few bytes too many
    // beats a page painted without its styles.
    return MATCHES_ANY_PAGE;
  }
};

const CUSTOM_PROPERTY_READ_REGEX = /var\(\s*(--[^\s,)]+)/gu;

const readCustomProperties = (text: string) =>
  [...text.matchAll(CUSTOM_PROPERTY_READ_REGEX)].flatMap(
    (match) => match[1] ?? [],
  );

const indexDeclaration = (declaration: Declaration): IndexedDeclaration => {
  const { prop, value, important } = declaration;

  return {
    text: `${prop}:${value}${important ? '!important' : ''}`,
    customProperty: prop.startsWith('--') ? prop : undefined,
    reads: readCustomProperties(value),
    isAnimation: /animation(-name)?$/iu.test(prop),
    value,
  };
};

const GROUP_AT_RULES = new Set(['media', 'supports', 'document', 'layer']);

const indexNodes = (container: Container): IndexedNode[] =>
  container.nodes?.flatMap((node) => indexNode(node) ?? []) ?? [];

const indexNode = (node: ChildNode): IndexedNode | null => {
  if (node.type === 'rule') {
    const rule = node as Rule;
    const hasOnlyDeclarations = rule.nodes.every(
      (child) => child.type === 'decl' || child.type === 'comment',
    );

    return {
      kind: 'rule',
      selectors: rule.selectors.map((text) => ({
        text,
        matches: parseSelector(text),
      })),
      declarations: hasOnlyDeclarations
        ? rule.nodes
            .filter((child): child is Declaration => child.type === 'decl')
            .map(indexDeclaration)
        : [],
      text: hasOnlyDeclarations ? undefined : rule.toString(),
    };
  }

  if (node.type === 'atrule') {
    const atRule = node as AtRule;
    const name = atRule.name.toLowerCase();

    // NOTE: only valid first in a stylesheet, which this one is not.
    if (name === 'charset') return null;

    if (/keyframes$/u.test(name)) {
      return {
        kind: 'keyframes',
        name: atRule.params.trim(),
        text: atRule.toString(),
      };
    }

    if (GROUP_AT_RULES.has(name) && atRule.nodes) {
      return {
        kind: 'group',
        prelude: `@${atRule.name} ${atRule.params}`.trim(),
        children: indexNodes(atRule),
      };
    }

    return { kind: 'raw', text: atRule.toString() };
  }

  // NOTE: comments, and declarations outside any rule (invalid CSS).
  return null;
};

// Parsed once per stylesheet text and process: the work left per page is
// matching class names against the index. Bounded, for development, where
// each rebuild brings new texts.
const INDEX_CACHE_LIMIT = 64;
const indexByContent = new Map<string, IndexedNode[]>();

const indexStylesheet = (content: string): IndexedNode[] => {
  const cached = indexByContent.get(content);
  if (cached) return cached;

  let index: IndexedNode[];
  try {
    index = indexNodes(postcss.parse(content));
  } catch {
    // NOTE: unparsable CSS is kept whole, exactly as the page had it.
    index = [{ kind: 'raw', text: content }];
  }

  if (indexByContent.size >= INDEX_CACHE_LIMIT) {
    indexByContent.delete(indexByContent.keys().next().value as string);
  }

  indexByContent.set(content, index);

  return index;
};

// ----- Per page: the rules its markup can use -----

type Selection = {
  keptSelectorsByRule: Map<IndexedRule, string>;
  // The custom properties read by kept declarations, and those each kept
  // custom property definition reads in turn.
  readCustomProperties: Set<string>;
  definitionsByCustomProperty: Map<string, IndexedDeclaration[]>;
  animationValues: string[];
};

const selectRules = (
  nodes: IndexedNode[],
  classNames: ReadonlySet<string>,
  selection: Selection,
) => {
  nodes.forEach((node) => {
    if (node.kind === 'group') {
      selectRules(node.children, classNames, selection);
      return;
    }

    if (node.kind !== 'rule') return;

    const keptSelectors = node.selectors
      .filter(({ matches }) => matches(classNames))
      .map(({ text }) => text);

    if (keptSelectors.length === 0) return;

    selection.keptSelectorsByRule.set(node, keptSelectors.join(','));

    // NOTE: a rule kept whole (`text`) has no indexed declarations: the
    // custom properties it reads are found as it's written out.
    if (node.text) {
      readCustomProperties(node.text).forEach((name) =>
        selection.readCustomProperties.add(name),
      );
      selection.animationValues.push(node.text);
    }

    node.declarations.forEach((declaration) => {
      if (declaration.customProperty) {
        const definitions =
          selection.definitionsByCustomProperty.get(
            declaration.customProperty,
          ) ?? [];
        definitions.push(declaration);
        selection.definitionsByCustomProperty.set(
          declaration.customProperty,
          definitions,
        );
        return;
      }

      declaration.reads.forEach((name) =>
        selection.readCustomProperties.add(name),
      );
      if (declaration.isAnimation) {
        selection.animationValues.push(declaration.value);
      }
    });
  });
};

// Custom properties the page can read: those read by kept declarations (and
// by the page's own markup), then those their kept definitions read, and on.
const findReachableCustomProperties = (selection: Selection) => {
  const reachable = new Set<string>();
  const pending = [...selection.readCustomProperties];

  while (pending.length > 0) {
    const name = pending.pop() as string;

    if (!reachable.has(name)) {
      reachable.add(name);
      selection.definitionsByCustomProperty.get(name)?.forEach((definition) => {
        pending.push(...definition.reads);
        // NOTE: an animation may be named through a custom property.
        selection.animationValues.push(definition.value);
      });
    }
  }

  return reachable;
};

const writeRules = (
  nodes: IndexedNode[],
  selection: Selection,
  reachableCustomProperties: ReadonlySet<string>,
  animationWords: ReadonlySet<string>,
): string =>
  nodes
    .map((node) => {
      switch (node.kind) {
        case 'group': {
          const children = writeRules(
            node.children,
            selection,
            reachableCustomProperties,
            animationWords,
          );

          return children ? `${node.prelude}{${children}}` : '';
        }

        case 'keyframes':
          return animationWords.has(node.name) ? node.text : '';

        case 'raw':
          return node.text;
        default: {
          const selectors = selection.keptSelectorsByRule.get(node);

          if (!selectors) return '';
          if (node.text) return node.text;

          const declarations = node.declarations
            .filter(
              ({ customProperty }) =>
                !customProperty ||
                reachableCustomProperties.has(customProperty),
            )
            .map(({ text }) => text);

          return declarations.length > 0
            ? `${selectors}{${declarations.join(';')}}`
            : '';
        }
      }
    })
    .join('');

/**
 * The part of stylesheets that a page's markup uses: the rules whose
 * selectors can match the class names in `html`, the custom properties those
 * rules read (transitively), the @keyframes they animate with, and every rule
 * that doesn't depend on a class name (element and attribute selectors,
 * `:root` tokens, `[data-theme]`, @font-face).
 *
 * Conservative: a rule is dropped only when a class it requires is on no
 * element; anything this can't tell (`:not()`, an unreadable selector) is
 * kept. Selectors are matched by class names only — `.a .b` is kept when the
 * page has both classes anywhere — so the result can only hold too much,
 * never too little, for the markup it was computed from.
 */
const extractCriticalCss = (
  stylesheets: readonly string[],
  html: string,
): string => {
  const classNames = new Set(
    [...html.matchAll(/\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/giu)].flatMap(
      (match) => (match[1] ?? match[2] ?? '').split(/\s+/u).filter(Boolean),
    ),
  );

  const indexes = stylesheets.map(indexStylesheet);
  const selection: Selection = {
    keptSelectorsByRule: new Map(),
    // NOTE: the markup reads custom properties too (`style="…var(--x)"`).
    readCustomProperties: new Set(readCustomProperties(html)),
    definitionsByCustomProperty: new Map(),
    animationValues: [],
  };

  // NOTE: across every stylesheet at once — one defines the tokens (`:root`)
  // that another's rules read.
  indexes.forEach((index) => selectRules(index, classNames, selection));

  const reachableCustomProperties = findReachableCustomProperties(selection);
  const animationWords = new Set(
    selection.animationValues.flatMap((value) => value.split(/[\s,()]+/u)),
  );

  return indexes
    .map((index) =>
      writeRules(index, selection, reachableCustomProperties, animationWords),
    )
    .join('');
};

// ----- In the page -----

const INLINED_STYLESHEET_REGEX =
  /<style\b[^>]*?\sdata-href="([^"]*)"[^>]*>([\s\S]*?)<\/style\s*>/giu;

/**
 * Replaces a page's inlined stylesheets with the part of them its markup uses
 * (its critical CSS), and loads the whole stylesheets after the markup.
 *
 * Call it on the finished page: after the app's markup and the remotes'
 * stylesheets (buildRemoteHeadTags) are in.
 *
 *   resolve({ html: inlineCriticalCss(html) });
 *
 * - The inlined stylesheets are every `<style data-href="URL">` of the page:
 *   the host's own (InlineStylesheetsPlugin) and its remotes'
 *   (buildRemoteHeadTags). They become ONE `<style>`, where the first was,
 *   holding only the rules the page's markup can use (see extractCriticalCss).
 *   Its first paint needs nothing else.
 * - Each one is then loaded whole by a `<link rel="stylesheet" href="URL">`
 *   at the end of `<body>`: it doesn't hold the first paint (only content
 *   after it, and there is none), the browser caches it apart from the page,
 *   and it styles whatever the page renders later in the browser (dialogs,
 *   menus, the next route). Linked, not loaded by a script: nothing inline
 *   for a Content Security Policy to allow.
 * - The critical `<style>` has no `data-href`: webpack's CSS loader takes a
 *   `<style data-href>` for the whole stylesheet and would never load it.
 *   The `<link href>` is what it finds instead.
 *
 * NOTE: the page's scripts run once those stylesheets have loaded (a page's
 * scripts wait for its pending stylesheets), so the app starts fully styled.
 * NOTE: CSS a chunk loads later is appended to `<body>` (prod.fragment.mts),
 * so it still comes after these stylesheets, as it would after <head>'s.
 * NOTE: a page with no `<style data-href>` is returned as it is.
 */
const inlineCriticalCss = (html: string): string => {
  const stylesheets = [...html.matchAll(INLINED_STYLESHEET_REGEX)].map(
    ([tag, href = '', content = '']) => ({ tag, href, content }),
  );

  if (stylesheets.length === 0) return html;

  const markup = html.replace(INLINED_STYLESHEET_REGEX, '');
  const criticalCss = extractCriticalCss(
    // NOTE: undoes the only escape the inlining adds (`<\/style`).
    stylesheets.map(({ content }) =>
      content.replace(/<\\\/style/giu, '</style'),
    ),
    markup,
  ).replace(/<\/style/giu, '<\\/style');

  // NOTE: `href` is taken from the attribute as written: already escaped.
  const linkTags = stylesheets
    .map(({ href }) => `<link rel="stylesheet" href="${href}" />`)
    .join('');

  let isFirst = true;
  // NOTE: every replacement goes through a function, never a replacement
  // string — `$&` / `$'` in the CSS or markup would be expanded.
  const withCriticalCss = html.replace(INLINED_STYLESHEET_REGEX, () => {
    if (!isFirst) return '';
    isFirst = false;
    return `<style>${criticalCss}</style>`;
  });

  const bodyEnd = withCriticalCss.lastIndexOf('</body>');

  return bodyEnd === -1
    ? `${withCriticalCss}${linkTags}`
    : `${withCriticalCss.slice(0, bodyEnd)}${linkTags}${withCriticalCss.slice(bodyEnd)}`;
};

export { extractCriticalCss, inlineCriticalCss };
