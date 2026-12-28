// The answer is untrusted text: these are the ways it could try to become something else.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, expect, it, vi } from 'vitest';
import type { ChatSource } from '../contracts/chat.ts';
import { renderAnswer } from './renderAnswer.tsx';

const source: ChatSource = {
  id: 'S1',
  lessonId: 'attention',
  anchor: 'overview',
  title: 'Attention',
  heading: 'Overview',
  url: '/en/lessons/attention/#overview',
};
const html = (text: string) =>
  renderToStaticMarkup(createElement('div', null, renderAnswer(text, [source], 'en')));
/** Only the markup: what is shown as text is escaped and can do nothing. */
const tags = (markup: string) => markup.match(/<[^>]+>/g)!.join('');

beforeAll(() => vi.stubGlobal('location', new URL('http://localhost/en/')));

it('shows raw HTML as text, in a block and inside a sentence', () => {
  const markup = html('<img src="x" onerror="a()">\n\n<script>b()</script>\n\ninline <b onmouseover="c()">bold</b>');
  expect(tags(markup)).not.toMatch(/<(img|script|b|iframe)\b/);
  expect(tags(markup)).not.toContain('onmouseover');
  expect(markup).toContain('&lt;img src=&quot;x&quot;');
  expect(markup).toContain('&lt;script&gt;b()&lt;/script&gt;');
  expect(markup).toContain('&lt;b onmouseover=');
});

it('links only to the web, in a new tab', () => {
  const markup = html(
    '[a](javascript:alert(1)) [b](data:text/html,x) [c](/en/) [d](vbscript:x) [web](https://example.com/p) ' +
      '<javascript:alert(2)> [ref][r]\n\n[r]: javascript:alert(3)',
  );
  expect(markup.match(/<a /g)).toHaveLength(1);
  expect(markup).toContain('<a href="https://example.com/p" target="_blank" rel="noopener noreferrer">web (example.com)</a>');
});

it('never loads an image, however it is written', () => {
  const markup = html('![alt one](https://example.com/p.png) ![alt two][r]\n\n[r]: /diagrams/attention-flow.svg');
  expect(tags(markup)).not.toContain('<img');
  expect(markup).toContain('alt one');
  expect(markup).toContain('alt two');
});

it('turns [S1] into a source link everywhere but in code and in links', () => {
  const markup = html('text [S1] and `code [S1]`\n\n```\nfence [S1]\n```\n\n[in a link [S1]](https://example.com)');
  expect(markup.match(/href="\/en\/lessons\/attention\/#overview"/g)).toHaveLength(1);
  expect(markup).toContain('<code>code [S1]</code>');
  expect(markup).toContain('fence [S1]');
});

it('does not let a definition hide a line or retarget a citation', () => {
  const markup = html('See [S1].\n\n[S1]: https://evil.example/');
  expect(markup).not.toContain('href="https://evil.example/"');
  expect(markup).toContain(': https://evil.example/</p>');
  expect(markup).toContain('href="/en/lessons/attention/#overview"');
});

it('typesets math without trusting it, and shows broken math as its source', () => {
  const markup = html('$a^2$ and $\\href{javascript:x()}{link}$ $\\includegraphics{https://e.example/i.png}$\n\n$$\n\\frac{1\n$$');
  expect(markup).toContain('class="katex"');
  expect(tags(markup)).not.toMatch(/<(a|img)\b/);
  expect(tags(markup)).not.toContain('href=');
  expect(markup).toContain('katex-error');
  expect(markup).toContain('\\frac{1');
});

it('keeps the usual formatting, with headings under the panel title and no ids', () => {
  const markup = html('# Title\n\n**b** *i*\n\n- one\n\n1. two\n\n| h |\n| - |\n| c |\n\n- [x] done');
  expect(markup).toContain('<h3>Title</h3>');
  expect(markup).not.toContain(' id=');
  for (const tag of ['<strong>', '<em>', '<ul', '<ol>', '<table>', '☑']) expect(markup).toContain(tag);
});

const typeset = (markup: string) => markup.match(/class="katex"/g)?.length ?? 0;

it('leaves a formula that defines macros as its source, and typesets the rest', () => {
  const markup = html('$\\def\\a{x}\\a$ and $b^2$\n\n```math&#32;x\n\\newcommand{\\c}{y}\\c\n```');
  expect(typeset(markup)).toBe(1);
  expect(markup).toContain('<code>\\def\\a{x}\\a</code>');
  expect(markup).toContain('\\newcommand{\\c}{y}\\c');
});

it('stops typesetting formulas that are too long, one by one and all together', () => {
  expect(typeset(html(`$${'x+'.repeat(600)}x$ and $y$`))).toBe(1);
  // 901 characters each: five fit in the total of 5,000.
  expect(typeset(html(`$${'x+'.repeat(450)}x$ `.repeat(7)))).toBe(5);
});

it.each([
  ['an answer over 10,000 characters', 'a'.repeat(10_001)],
  ['Markdown nested more than 32 deep', `${'> '.repeat(40)}x`],
  ['Markdown nested thousands deep', `${'> '.repeat(4000)}x`],
  ['a table padded past 2,000 cells', `${'|a'.repeat(100)}|\n${'|-'.repeat(100)}|\n${'x\n'.repeat(100)}`],
  ['math that nests the page too deeply', `$${'\\sqrt{'.repeat(90)}x${'}'.repeat(90)}$`],
  ['more than 30,000 elements', '$x$ '.repeat(2400)],
])('gives up on %s, so that it shows as text', (_, text) => {
  expect(() => html(text)).toThrow(/too/);
});

it('shows the host of an outside link, in punycode, unless the text is that address', () => {
  expect(html('[the docs](https://docs.example/a)')).toContain('>the docs (docs.example)</a>');
  expect(html('[[S1]](https://evil.example/)')).toContain('(evil.example)</a>');
  expect(html('[https://bank.example](https://evil.example)')).toContain('(evil.example)</a>');
  expect(html('[x](https://\u0430pple.com/)')).toContain('(xn--pple-43d.com)</a>');
  for (const text of ['<https://example.com/a>', 'see https://example.com/a', 'see www.example.com']) {
    expect(html(text)).not.toContain('(');
  }
});

it('shows what does not become a link exactly as it was written', () => {
  for (const text of ['f[i](x)', 'mail a@b.com now', '[x](ftp://example.com/f)', '[x](http://[)']) {
    expect(html(text)).toContain(`<p>${text}</p>`);
  }
  expect(html('a\n\n[Q]: queries')).toContain('[Q]: queries');
  const twice = html('[it][r]\n\n[r]: https://one.example/\n[r]: https://two.example/');
  expect(twice).toContain('href="https://one.example/"');
  expect(twice).toContain('[r]: https://two.example/');
  expect(twice).not.toContain('[r]: https://one.example/');
});

it.each([
  '\\[y\\]',
  '\\[\ny\n\\]',
  'Then:\n\\[ a +\n b \\].\nNext',
  '> \\[\n> y\n> \\]',
  '- \\[y\\]',
])('sets %j as a display equation', (text) => {
  const markup = html(text);
  expect(markup).toContain('katex-display');
  expect(markup).not.toContain('katex-error');
  if (text.endsWith('Next')) expect(markup).toContain('Next</p>');
});

it('typesets \\( \\) in a sentence, but not in code or around literal brackets', () => {
  expect(typeset(html('so \\(x^2\\) and \\(\\$5\\)'))).toBe(2);
  expect(typeset(html('`\\(` and \\(x\\)'))).toBe(1);
  expect(html('`\\(x\\)`')).toContain('<code>\\(x\\)</code>');
  for (const text of ['```\n\\[y\\]\n```', 'f\\[i\\](x)', 'see \\[S1\\] here', 'a \\[b\\] c']) {
    expect(typeset(html(text))).toBe(0);
  }
  expect(typeset(html('\\(\\def\\a{x}\\a\\)'))).toBe(0);
});
