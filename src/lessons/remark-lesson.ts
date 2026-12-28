// Loaded by astro.config.mjs through Node's type stripping: keep `.ts` import paths and erasable syntax only.
import type { Element } from 'hast';
import type { Nodes, Parent, Root } from 'mdast';
import type { LeafDirective } from 'mdast-util-directive';
import type { VFile } from 'vfile';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { visualizations, type VisualizationMeta } from '../visualizations/meta.ts';
import { anchorOf, isRootRelative, isVisualization, normalizeLessonTree, visitNodes } from './markdown.ts';

export default function remarkLesson() {
  return (tree: Root, file: VFile): void => {
    const locale: Locale = file.path?.endsWith('.en.md') ? 'en' : 'th';
    normalizeLessonTree(tree, String(file.value));
    nameUnanchoredHeadings(tree);
    decorate(tree, locale, definitionUrls(tree));
  };
}

// Astro would slug these from their text, which can repeat an authored anchor. Anchors never contain "_".
function nameUnanchoredHeadings(tree: Root): void {
  let count = 0;
  visitNodes(tree, (node) => {
    if (node.type !== 'heading' || anchorOf(node) !== null) return;
    count += 1;
    node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id: `heading_${count}` } };
  });
}

function definitionUrls(tree: Root): ReadonlyMap<string, string> {
  const urls = new Map<string, string>();
  visitNodes(tree, (node) => {
    if (node.type === 'definition') urls.set(node.identifier, node.url);
  });
  return urls;
}

function decorate(parent: Parent, locale: Locale, definitions: ReadonlyMap<string, string>): void {
  parent.children = parent.children.map((child) => {
    const node = child as Nodes;
    if (isVisualization(node)) return placeholder(node, locale);
    // Astro imports relative images before validate() runs and would fail with its own error. Dropping them
    // here lets the build fail on UNSAFE_URL instead.
    if (node.type === 'image' && !isRootRelative(node.url)) return { type: 'text', value: node.alt ?? '' };
    if (node.type === 'imageReference' && !isRootRelative(definitions.get(node.identifier) ?? '')) {
      return { type: 'text', value: node.alt ?? '' };
    }
    // Before wrapping: table cells can hold images too.
    if ('children' in node) decorate(node, locale, definitions);
    if (node.type === 'table') return scrollBox(node, t(locale, 'content.table'));
    if (node.type === 'math') return scrollBox(node, t(locale, 'content.equation'));
    return child;
  });
}

// Wide tables and equations scroll in their own box; tabindex lets keyboard users reach the hidden part.
function scrollBox(node: Nodes, label: string): Parent['children'][number] {
  return {
    type: 'blockquote',
    data: { hName: 'div', hProperties: { className: ['scroll-box'], tabIndex: 0, role: 'group', ariaLabel: label } },
    children: [node],
  } as Parent['children'][number];
}

function placeholder(node: LeafDirective, locale: Locale): LeafDirective {
  const id = node.attributes?.id ?? '';
  const meta = Object.hasOwn(visualizations, id) ? visualizations[id] : undefined;
  node.data = {
    ...node.data,
    hName: 'div',
    hProperties: {
      className: ['viz'],
      'data-testid': `viz-${id}`,
      'data-viz-id': id,
      'data-viz-state': 'idle',
      // Lets CSS reserve the mounted height before the widget code arrives.
      'data-viz-kind': meta?.kind,
    },
    hChildren: meta ? placeholderContent(meta, locale) : [],
  };
  node.children = [];
  return node;
}

function placeholderContent(meta: VisualizationMeta, locale: Locale): Element[] {
  const content: Element[] = [
    element('p', { className: ['viz-label'] }, meta.label[locale]),
    element('p', { className: ['viz-description'] }, meta.description[locale]),
  ];
  if (meta.kind !== 'diagram') return content;
  return [
    ...content,
    element('img', { src: meta.src, alt: meta.label[locale], width: meta.width, height: meta.height }),
  ];
}

const element = (tagName: string, properties: Element['properties'], text?: string): Element => ({
  type: 'element',
  tagName,
  properties,
  children: text === undefined ? [] : [{ type: 'text', value: text }],
});
