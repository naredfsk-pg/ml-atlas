import type { Root } from 'mdast';
import { toString } from 'mdast-util-to-string';
import remarkDirective from 'remark-directive';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { expect, it } from 'vitest';
import { KEBAB } from '../contracts/core.ts';
import remarkLesson from './remark-lesson.ts';

function run(source: string, locale = 'th'): Root {
  const tree = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkDirective).parse(source);
  const file = { path: `/x/attention.${locale}.md`, value: source };
  remarkLesson()(tree, file as unknown as Parameters<ReturnType<typeof remarkLesson>>[1]);
  return tree;
}

it.each(['เวลา 10:30 น.', 'see note:abc here', ':::tip\nbody\n:::', '::other{a="1"}'])(
  'keeps %s literal',
  (source) => {
    const tree = run(source);
    expect(toString(tree).replace(/\s/g, '')).toBe(source.replace(/\s/g, ''));
    expect(JSON.stringify(tree)).not.toContain('Directive');
  },
);

it('turns {#anchor} into the heading id and removes it from the text', () => {
  const [heading] = run('## เวลา 10:30 {#time}').children;
  expect(toString(heading!)).toBe('เวลา 10:30');
  expect(heading?.data?.hProperties).toEqual({ id: 'time' });
});

it('renders a diagram placeholder in the file locale with a fallback image', () => {
  const [node] = run('::visualization{id="attention-flow"}', 'en').children;
  expect(node?.data).toMatchObject({
    hName: 'div',
    hProperties: { 'data-testid': 'viz-attention-flow', 'data-viz-id': 'attention-flow', 'data-viz-state': 'idle' },
    hChildren: [
      { tagName: 'p', properties: { className: ['viz-label'] }, children: [{ value: 'Attention data flow' }] },
      { tagName: 'p', properties: { className: ['viz-description'] } },
      { tagName: 'img', properties: { src: '/diagrams/attention-flow.svg', alt: 'Attention data flow' } },
    ],
  });
});

it('does not crash on an unknown visualization id', () => {
  expect(() => run('::visualization{id="constructor"}')).not.toThrow();
  expect(() => run('::visualization')).not.toThrow();
});

it('wraps tables and block equations in a focusable scroll box', () => {
  const [node] = run('$$\nx\n$$').children;
  expect(node?.data).toMatchObject({ hName: 'div', hProperties: { className: ['scroll-box'], tabIndex: 0 } });
});

it('drops relative images inside table cells before Astro can try to import them', () => {
  const tree = run('| a |\n| - |\n| ![diagram](./a.png) |\n| ![ref][r] |\n\n[r]: ./b.png');
  expect(JSON.stringify(tree)).not.toContain('"type":"image');
  expect(toString(tree)).toContain('diagram');
});

it('gives headings without an anchor an id that no authored anchor can equal', () => {
  const headings = run('## ภาพรวม {#overview}\n\n#### Overview\n\n#### Overview').children;
  const ids = headings.map((heading) => heading.data?.hProperties?.id as string);
  expect(ids[0]).toBe('overview');
  expect(new Set(ids).size).toBe(3);
  ids.slice(1).forEach((id) => expect(id).not.toMatch(KEBAB));
});
