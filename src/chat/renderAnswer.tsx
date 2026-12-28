// Turns a finished answer into React elements (contract section 9). The text is untrusted: only the listed
// elements are let through, and what would cost too much to draw is left as text.
// Loaded on demand with its parser, KaTeX and the equation styles.
import 'katex/dist/katex.min.css';
import type { Element, ElementContent, Root as HastRoot, Text as HastText } from 'hast';
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import { toHast } from 'mdast-util-to-hast';
import type { ComponentProps, ReactNode } from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import rehypeKatex from 'rehype-katex';
import { unified } from 'unified';
import { VFile } from 'vfile';
import type { ChatSource } from '../contracts/chat.ts';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { segmentsOf } from './conversation.ts';
import { parseAnswer, webHost } from './parseAnswer.ts';
import { SourceLink } from './SourceLink.tsx';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      /** A `[S<n>]` marker on its way to becoming a source link; never reaches the DOM. */
      'source-ref': { href: string; children?: ReactNode };
    }
  }
}

const ALLOWED = new Set(
  'p br hr ul ol li strong em del h1 h2 h3 h4 h5 h6 blockquote pre code table thead tbody tr th td a'.split(' '),
);
// tradeoff: ceilings on what KaTeX may be asked to draw. A macro can multiply a short formula without
// bound, so formulas that define one are never typeset, even harmless ones.
const LIMIT = { formula: 1000, math: 5000, outDepth: 400, outNodes: 30_000 };
const DEFINES = /\\(?:[gex]?def|let|futurelet|global|long|newcommand|renewcommand|providecommand)(?![A-Za-z])/;

const typesetter = unified().use(rehypeKatex, { trust: false, maxSize: 10, strict: 'ignore' });

export function renderAnswer(text: string, sources: ChatSource[], locale: Locale): ReactNode {
  const html = toHast(parseAnswer(text)) as HastRoot;
  const safe: HastRoot = { type: 'root', children: allow(html.children as ElementContent[], sources, false) };
  limitFormulas(safe, { length: 0 });
  const typeset = typesetter.runSync(safe, new VFile()) as HastRoot;
  checkSize(typeset);

  return toJsxRuntime(typeset, {
    Fragment,
    jsx,
    jsxs,
    components: {
      a: ({ children, ...link }: ComponentProps<'a'>) => <a {...link}>{children}</a>,
      'source-ref': ({ href, children }: { href: string; children?: ReactNode }) => (
        <SourceLink locale={locale} url={href} inline>
          {children}
        </SourceLink>
      ),
      // The panel's title is the h2, so an answer's headings start below it.
      h1: 'h3',
      h2: 'h3',
      h3: 'h4',
      h4: 'h5',
      h5: 'h6',
      // Anything that scrolls sideways has to be reachable by keyboard.
      pre: (block: ComponentProps<'pre'>) => <pre {...block} tabIndex={0} />,
      span: (span: ComponentProps<'span'>) => (
        <span {...span} tabIndex={span.className === 'katex-display' ? 0 : undefined} />
      ),
      table: (table: ComponentProps<'table'>) => (
        <div className="scroll-box" role="region" aria-label={t(locale, 'content.table')} tabIndex={0}>
          <table {...table} />
        </div>
      ),
    },
  });
}

/** `literal` is set inside code and links, where `[S1]` is only text. */
function allow(nodes: ElementContent[], sources: ChatSource[], literal: boolean): ElementContent[] {
  return nodes.flatMap((node): ElementContent[] => {
    if (node.type === 'text') return literal ? [node] : cite(node.value, sources);
    if (node.type !== 'element') return [];
    // A task list's checkbox.
    if (node.tagName === 'input') return [{ type: 'text', value: node.properties['checked'] ? '☑' : '☐' }];
    const children = allow(node.children, sources, literal || ['code', 'pre', 'a'].includes(node.tagName));
    const properties = allowedProperties(node);
    const unsafeLink = node.tagName === 'a' && properties['href'] === undefined;
    if (!ALLOWED.has(node.tagName) || unsafeLink) return children;
    if (node.tagName === 'a') children.push(...hostNote(String(properties['href']), textOf(node)));
    return [{ type: 'element', tagName: node.tagName, properties, children }];
  });
}

function allowedProperties({ tagName, properties }: Element): Element['properties'] {
  if (tagName === 'a') {
    const href = String(properties['href'] ?? '');
    return webHost(href) === null ? {} : { href, target: '_blank', rel: ['noopener', 'noreferrer'] };
  }
  if (tagName === 'code') {
    const classes = Array.isArray(properties['className']) ? properties['className'] : [];
    const kept = classes.filter((name) => /^(language|math)-/.test(String(name)));
    return kept.length > 0 ? { className: kept } : {};
  }
  if (tagName === 'ol') return { start: properties['start'] };
  if (tagName === 'th' || tagName === 'td') return { align: properties['align'] };
  return {};
}

/** A model writes both the words and the address of a link, so an outside link says where it goes. */
function hostNote(href: string, label: string): HastText[] {
  const labelIsAddress = label === href || `http://${label}` === href;
  return labelIsAddress ? [] : [{ type: 'text', value: ` (${webHost(href)})` }];
}

function cite(text: string, sources: ChatSource[]): (HastText | Element)[] {
  return segmentsOf({ text, sources }).map((segment) =>
    segment.kind === 'text'
      ? { type: 'text', value: segment.text }
      : {
          type: 'element',
          tagName: 'source-ref',
          properties: { href: segment.url },
          children: [{ type: 'text', value: segment.text }],
        },
  );
}

/** rehype-katex typesets by class name, so a formula stripped of it is shown as its source. */
function limitFormulas(parent: HastRoot | Element, total: { length: number }): void {
  for (const child of parent.children) {
    if (child.type !== 'element') continue;
    const classes = child.properties['className'];
    if (!Array.isArray(classes) || !classes.includes('language-math')) {
      limitFormulas(child, total);
      continue;
    }
    const formula = textOf(child);
    const costly = DEFINES.test(formula) || formula.length > LIMIT.formula;
    if (!costly) total.length += formula.length;
    if (costly || total.length > LIMIT.math) child.properties = {};
  }
}

/** KaTeX can make a short source into a tree that stalls or crashes the tab. Walks without recursion. */
function checkSize(tree: HastRoot): void {
  const stack: [HastRoot | HastRoot['children'][number], number][] = [[tree, 0]];
  let count = 0;
  while (stack.length > 0) {
    const [node, depth] = stack.pop()!;
    count += 1;
    if (depth > LIMIT.outDepth || count > LIMIT.outNodes) throw new Error('formatted answer too large');
    if ('children' in node) node.children.forEach((child) => stack.push([child, depth + 1]));
  }
}

function textOf(node: ElementContent): string {
  if (node.type === 'text') return node.value;
  return node.type === 'element' ? node.children.map(textOf).join('') : '';
}
