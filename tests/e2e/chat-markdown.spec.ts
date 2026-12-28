// A finished answer is rendered as Markdown and LaTeX, and stays untrusted (contract section 9).
import type { Locator, Page } from '@playwright/test';
import type { ChatSource } from '../../src/contracts/chat.ts';
import { answers, answerWith, ask, askAndWait, openReadyChat } from './chat-support.ts';
import { CHAT_URL } from './env.ts';
import { expect, test } from './support.ts';

test.use({ baseURL: CHAT_URL });

const SOURCE: ChatSource = {
  id: 'S1', lessonId: 'attention', anchor: 'overview', title: 'Attention', heading: 'Overview',
  url: '/en/lessons/attention/#overview',
};

const FORMATTED = `**bold words** and *slanted words*

## Heading inside an answer

- first item
- second item

| left | right |
| ---- | ----- |
| one  | two   |

\`\`\`python
print("[S1]")
\`\`\`

Inline code \`cite [S1] here\`, inline math $a^2 + b^2$ and a block:

$$
y = \\sum_i w_i x_i
$$

Cited outside code [S1].`;

const HOSTILE = `**rendered**

<img src="x-injected" onerror="window.pwned = 1">

<script>window.pwned = 2</script>

inline <b onmouseover="window.pwned = 3">html</b>

[script link](javascript:window.pwned=4) and [data link](data:text/html,hello) and [web link](https://example.com/page)

![picture of a pixel](https://example.com/pixel.png) ![local picture](/diagrams/attention-flow.svg)

$\\href{javascript:window.pwned=5}{math link}$ and $\\includegraphics{https://example.com/math.png}$`;

// The home page loads no lesson styles, so equations only look right if the answer brings its own.
test('AC-11 a finished answer renders Markdown and math, and leaves [S1] inside code alone', async ({ page }) => {
  const answer = await answerFrom(page, FORMATTED);
  await expect(answer.locator('strong')).toHaveText('bold words');
  await expect(answer.locator('em').filter({ hasText: 'slanted words' })).toHaveCount(1);
  const heading = answer.getByRole('heading', { name: 'Heading inside an answer' });
  await expect(heading).toBeVisible();
  expect(await heading.getAttribute('id')).toBeNull();
  await expect(answer.getByRole('listitem').filter({ hasText: /^(first|second) item$/ })).toHaveCount(2);
  await expect(answer.getByRole('cell')).toHaveText(['one', 'two']);
  await expect(answer.locator('pre code')).toContainText('print("[S1]")');
  await expect(answer.locator('code').filter({ hasText: 'cite [S1] here' })).toHaveCount(1);
  await expect(answer.locator('code a, pre a')).toHaveCount(0);
  await expect(answer.locator('.katex-display')).toHaveCount(1);
  await expect(answer.locator('.katex')).toHaveCount(2);
  await expect(answer.locator('.katex-error')).toHaveCount(0);
  await expect(answer.locator('.katex-mathml').first()).toHaveCSS('position', 'absolute');
  await expect(answer.locator(`a[href="${SOURCE.url}"]`).filter({ hasText: /^\[S1\]$/ })).toHaveCount(1);
  await expect(answer).not.toContainText('**');
});

test('AC-11 markup in a rendered answer stays inert text and nothing is fetched', async ({ page }) => {
  const images: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && !request.url().endsWith('/favicon.svg')) images.push(request.url());
  });
  const answer = await answerFrom(page, HOSTILE);
  // Without this the checks below would also pass on an answer that is not rendered at all.
  await expect(answer.locator('strong')).toHaveText('rendered');

  for (const literal of ['<img src="x-injected"', '<script>window.pwned = 2</script>', '<b onmouseover=']) {
    await expect(answer).toContainText(literal);
  }
  await expect(answer.locator('img, script, b[onmouseover], iframe')).toHaveCount(0);
  await expect(answer.locator('a[href^="javascript" i], a[href^="data" i]')).toHaveCount(0);
  await expect(answer.getByRole('link', { name: /script link|data link/ })).toHaveCount(0);
  await expect(answer).toContainText('[script link](javascript:window.pwned=4)');
  await expect(answer).toContainText('picture of a pixel');
  await expect(answer).toContainText('local picture');

  const external = answer.getByRole('link', { name: 'web link' });
  await expect(external).toHaveAttribute('href', 'https://example.com/page');
  await expect(external).toHaveAttribute('target', '_blank');
  await expect(external).toHaveAttribute('rel', /(?=.*noopener)(?=.*noreferrer)/);

  expect(await page.evaluate(() => (window as { pwned?: number }).pwned)).toBeUndefined();
  expect(images).toEqual([]);
});

// Each of these once froze or crashed the tab; past the limits of section 9 the answer is shown as written.
const OVERSIZED: readonly { name: string; text: string; asWritten: string }[] = [
  { name: 'square roots nested 90 deep', text: `$${'\\sqrt{'.repeat(90)}x${'}'.repeat(90)}$`, asWritten: '\\sqrt{\\sqrt{' },
  { name: '900 nested list markers', text: `${'- '.repeat(900)}x`, asWritten: '- - - - - - ' },
  // Too shallow to crash anything, so it shows the depth limit itself on every run.
  { name: 'list markers nested past the depth limit', text: `${'- '.repeat(40)}x`, asWritten: '- - - - - - ' },
  {
    name: 'a 710 character macro formula',
    text: `$\\def\\a{${'x+'.repeat(200)}}${'\\a '.repeat(100)}$`,
    asWritten: '\\def\\a{x+x+',
  },
  {
    name: 'a 100 by 100 table',
    text: `${'|a'.repeat(100)}|\n${'|-'.repeat(100)}|\n${'x\n'.repeat(100)}`,
    asWritten: '|a|a|a|a|',
  },
];
// Waits longer than the budget, so that a slow page is reported with its time rather than as a missing element.
const STILL_RESPONDING = { timeout: 15_000 };
// For two answers from a stubbed model. An ordinary pair takes about 1s; the frozen builds took 10s or died.
const BUDGET_MS = 5_000;

for (const { name, text, asWritten } of OVERSIZED) {
  test(`AC-11 an answer with ${name} leaves the tab and the panel working`, async ({ page }) => {
    // A first formatted answer loads the renderer, so the next one is formatted the moment it ends.
    await answerWith(page, '**ready**');
    await page.goto('/en/');
    await openReadyChat(page);
    await ask(page, 'warm up');
    await expect(answers(page).last().locator('strong')).toHaveText('ready');

    await answerWith(page, text);
    const started = Date.now();
    await ask(page, 'oversized');
    await expect(answers(page)).toHaveCount(2, STILL_RESPONDING);
    await expect(answers(page).last()).toHaveAttribute('data-state', 'done', STILL_RESPONDING);

    await answerWith(page, '**still here**');
    await ask(page, 'next question');
    await expect(answers(page).last().locator('strong')).toHaveText('still here', STILL_RESPONDING);
    expect.soft(Date.now() - started, 'ms until the next answer was on screen').toBeLessThan(BUDGET_MS);
    await expect(answers(page).nth(1)).toContainText(asWritten);
  });
}

test('AC-11 every external link names its host, even one dressed up as a citation', async ({ page }) => {
  const answer = await answerFrom(page, [
    'From the library [S1].',
    'Not from the library [[S1]](https://evil.example).',
    'Also [read this](https://evil.example/path) and [https://plain.example/page](https://plain.example/page).',
  ].join('\n\n'));
  await expect(answer).toContainText('[S1] (evil.example)');
  await expect(answer).toContainText('read this (evil.example)');
  // Its text already is the address, and the real citation is not an external link.
  await expect(answer).not.toContainText('(plain.example)');
  // The list of sources under the answer links there too.
  await expect(answer.locator(`a[href="${SOURCE.url}"]`).filter({ hasText: /^\[S1\]$/ })).toHaveCount(1);
});

test('AC-11 math written with \\( \\) and \\[ \\] is typeset, but not inside code', async ({ page }) => {
  const answer = await answerFrom(page, 'Inline \\(x^2\\) math.\n\n\\[y\\]\n\nCode `\\(kept\\)` stays.');
  await expect(answer.locator('.katex')).toHaveCount(2);
  await expect(answer.locator('.katex-display')).toHaveCount(1);
  await expect(answer.locator('code')).toHaveText('\\(kept\\)');
  await expect(answer).not.toContainText('\\[y');
});

test('AC-11 text that does not become a link is shown as written', async ({ page }) => {
  const answer = await answerFrom(page, '**Indexing** f[i](x) returns one element.\n\n[Q]: queries\n\nThe end.');
  await expect(answer.locator('strong')).toHaveText('Indexing');
  await expect.soft(answer).toContainText('f[i](x) returns one element');
  await expect.soft(answer).toContainText('[Q]: queries');
});

async function answerFrom(page: Page, text: string): Promise<Locator> {
  await answerWith(page, text, [SOURCE]);
  await page.goto('/en/');
  await openReadyChat(page);
  return askAndWait(page, 'format this');
}
