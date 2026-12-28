import { expect, it } from 'vitest';
import { chatSections } from './chat-sections.ts';

const body = [
  'Intro with *emphasis* and $x^2$.',
  '## One {#one}',
  '- first\n- second',
  '| a | b |\n| - | - |\n| 1 | 2 |',
  '#### Detail',
  '```js\nrun();\n```',
  '::visualization{id="weighted-sum"}',
  '## Two {#two}',
  'End at 10:30.',
].join('\n\n');

it('splits at h2/h3 into plain text sections', () => {
  const sections = chatSections({
    id: 'a',
    locale: 'en',
    slug: 'a-slug',
    title: 'A',
    summary: 'Summary.',
    aliases: ['AA'],
    body,
  });
  expect(sections.map(({ anchor, heading, url, text }) => ({ anchor, heading, url, text }))).toEqual([
    { anchor: null, heading: 'A', url: '/en/lessons/a-slug/', text: 'Summary.\nIntro with emphasis and x^2.' },
    {
      anchor: 'one',
      heading: 'One',
      url: '/en/lessons/a-slug/#one',
      text: 'first\nsecond\na | b\n1 | 2\nDetail\nrun();',
    },
    { anchor: 'two', heading: 'Two', url: '/en/lessons/a-slug/#two', text: 'End at 10:30.' },
  ]);
});
