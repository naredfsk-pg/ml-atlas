// Anchor and directive rules shared by the rendering plugin, validation and the search/chat indexes.
import type { Heading, Nodes, Paragraph, Parent, Root, Text } from 'mdast';
import type { LeafDirective } from 'mdast-util-directive';
import type {} from 'mdast-util-math';
import type {} from 'mdast-util-to-hast';
import { toString } from 'mdast-util-to-string';
import remarkDirective from 'remark-directive';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

export interface LessonHeading {
  readonly depth: number;
  readonly anchor: string | null;
  readonly text: string;
  readonly line: number;
}

// Ids the pages use themselves. A heading with one of them would steal its links and ARIA references.
const SYSTEM_IDS: readonly string[] = [
  'content',
  'site-nav',
  'toc-panel',
  'toc-title',
  'search',
  'search-hint',
  'home-search',
  'chat-panel',
  'chat-title',
  'chat-question',
  'chat-input-hint',
  'footnote-label',
  'relations-prerequisite-title',
  'relations-unlocks-title',
  'relations-application-title',
  'relations-related-title',
];
const VISUALIZATION_ID_SUFFIXES = ['detail', 'detail-expanded', 'errors', 'dialog-title'];

export const isReservedAnchor = (anchor: string, visualizationIds: readonly string[]): boolean =>
  SYSTEM_IDS.includes(anchor) ||
  visualizationIds.some((id) => VISUALIZATION_ID_SUFFIXES.some((suffix) => anchor === `${id}-${suffix}`));

const ANCHOR_SUFFIX = /\s*\{#([^{}]*)\}\s*$/;
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkDirective);

export function parseLesson(body: string): Root {
  const tree = parser.parse(body);
  normalizeLessonTree(tree, body);
  return tree;
}

/** Puts literal text back for every directive except `::visualization`, then strips `{#anchor}` into the heading id. */
export function normalizeLessonTree(tree: Root, source: string): void {
  restoreDirectives(tree, source);
  visitNodes(tree, (node) => {
    if (node.type === 'heading') applyAnchor(node);
  });
}

export const isVisualization = (node: Nodes): node is LeafDirective =>
  node.type === 'leafDirective' && node.name === 'visualization';

export function headingsOf(tree: Root): LessonHeading[] {
  const headings: LessonHeading[] = [];
  visitNodes(tree, (node) => {
    if (node.type !== 'heading') return;
    headings.push({ depth: node.depth, anchor: anchorOf(node), text: toString(node).trim(), line: lineOf(node) });
  });
  return headings;
}

export const anchorOf = (heading: Heading): string | null => {
  const id = heading.data?.hProperties?.id;
  return typeof id === 'string' ? id : null;
};

/** h2/h3 with an anchor: the sections that the in-page contents, search and chat link to. */
export const sectionHeadings = (tree: Root): (LessonHeading & { anchor: string })[] =>
  headingsOf(tree).filter(
    (heading): heading is LessonHeading & { anchor: string } =>
      (heading.depth === 2 || heading.depth === 3) && heading.anchor !== null,
  );

export const isRootRelative = (url: string): boolean => url.startsWith('/') && !url.startsWith('//');

export const lineOf = (node: Nodes): number => node.position?.start.line ?? 0;

export function visitNodes(node: Nodes, visit: (node: Nodes) => void): void {
  visit(node);
  if ('children' in node) node.children.forEach((child) => visitNodes(child, visit));
}

function restoreDirectives(parent: Parent, source: string): void {
  parent.children = parent.children.map((child) => {
    const node = child as Nodes;
    if (node.type === 'textDirective') return literalText(node, source);
    if (node.type === 'containerDirective' || (node.type === 'leafDirective' && !isVisualization(node))) {
      return { type: 'paragraph', position: node.position, children: [literalText(node, source)] } satisfies Paragraph;
    }
    if ('children' in node) restoreDirectives(node, source);
    return child;
  });
}

const literalText = (node: Nodes, source: string): Text => ({
  type: 'text',
  position: node.position,
  value: source.slice(node.position?.start.offset, node.position?.end.offset),
});

function applyAnchor(heading: Heading): void {
  const last = heading.children.at(-1);
  if (last?.type !== 'text') return;
  const match = ANCHOR_SUFFIX.exec(last.value);
  if (!match) return;
  last.value = last.value.slice(0, match.index);
  heading.data = { ...heading.data, hProperties: { ...heading.data?.hProperties, id: match[1] ?? '' } };
}
