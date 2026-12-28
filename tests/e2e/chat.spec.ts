// Chat panel against the mock model (contract sections 9 and 11).
import type { Page, Request } from '@playwright/test';
import type { ChatRequest } from '../../src/contracts/chat.ts';
import {
  answers, ask, askAndWait, lastModelRequest, mockStats, openChat, openReadyChat, questions,
} from './chat-support.ts';
import { CHAT_URL, TIMEOUT_URL } from './env.ts';
import { ATTENTION, DOT_PRODUCT, THAI, lessonPath } from './fixtures.ts';
import { expect, linkIn, test } from './support.ts';

test.use({ baseURL: CHAT_URL });

const nextChatPost = (page: Page): Promise<Request> =>
  page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/chat'));
const bodyOf = (request: Request): ChatRequest => request.postDataJSON() as ChatRequest;

test('AC-11 two turns from a lesson: the follow-up keeps the history and the lesson context', async ({ page, request }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await expect(page.getByTestId('chat-context-lesson')).toContainText(ATTENTION.title.en);
  await expect(page.getByTestId('chat-external-notice')).toBeHidden();

  const firstQuestion = 'What does ATTN compute?';
  const firstPost = nextChatPost(page);
  const first = await askAndWait(page, firstQuestion);
  expect(bodyOf(await firstPost)).toEqual({
    question: firstQuestion, locale: 'en', history: [], lessonId: 'attention', snapshot: null,
  });
  await expect(first).not.toContainText('[S99]');
  await expect(page.getByTestId('chat-source')).toHaveCount(1);

  const secondQuestion = 'Can you explain that further?';
  const secondPost = nextChatPost(page);
  await askAndWait(page, secondQuestion);
  const second = bodyOf(await secondPost);
  expect(second.lessonId).toBe('attention');
  expect(second.history.map((turn) => turn.role)).toEqual(['user', 'assistant']);
  expect(second.history[0]?.content).toBe(firstQuestion);
  expect(second.history[1]?.content.length).toBeGreaterThan(0);
  await expect(linkIn(page.getByTestId('chat-source').last())).toHaveAttribute(
    'href', new RegExp(`^${lessonPath(ATTENTION, 'en')}(#[a-z0-9-]+)?$`),
  );

  const upstream = await lastModelRequest(request);
  expect(upstream.model).toBe('mock');
  expect(upstream.stream).toBe(true);
  const turns = upstream.messages;
  const asked = turns.findIndex((turn) => turn.role === 'user' && turn.content.includes(firstQuestion));
  const answered = turns.findIndex((turn) => turn.role === 'assistant');
  expect(asked).toBeGreaterThanOrEqual(0);
  expect(answered).toBeGreaterThan(asked);
  expect(turns.length - 1).toBeGreaterThan(answered);
  expect(turns.at(-1)?.role).toBe('user');
  expect(turns.at(-1)?.content).toContain(secondQuestion);
  expect(JSON.stringify(turns)).toContain('[S1]');
  expect(JSON.stringify(turns)).toContain(ATTENTION.title.en);
});

test('AC-11 a cited source is linked in the answer and opens a real place in a lesson', async ({ page }) => {
  await page.goto('/en/');
  await openReadyChat(page);
  const answer = await askAndWait(page, 'What is Attention?');
  const source = linkIn(page.getByTestId('chat-source').first());
  const href = await source.getAttribute('href');
  expect(href).toMatch(/^\/en\/lessons\/(attention|dot-product|transformer)\/(#[a-z0-9-]+)?$/);
  await expect(answer.locator(`a[href="${href}"]`).filter({ hasText: 'S1' }).first()).toBeVisible();

  // The home page is not the cited lesson, so the source opens in a tab of its own (section 9).
  const [path = '', anchor] = (href ?? '').split('#');
  const opened = page.waitForEvent('popup', { timeout: 5_000 });
  await source.click();
  const tab = await opened;
  await expect(tab).toHaveURL(`${CHAT_URL}${href}`);
  await expect(tab.getByTestId('lesson-title')).toBeVisible();
  expect(new URL(tab.url()).pathname).toBe(path);
  // The intro section has no anchor; every anchored section is checked against dist in tests/build.
  await expect(anchor ? tab.locator(`[id="${anchor}"]`) : tab.getByTestId('lesson-title')).toBeInViewport();
});

test('AC-11 a question the library does not cover says so and shows no sources', async ({ page }) => {
  await page.goto('/en/');
  await openReadyChat(page);
  await expect(page.getByTestId('chat-context-lesson')).toHaveCount(0);
  const answer = await askAndWait(page, 'zzqx qqzz vvkk');
  await expect(answer).toContainText('Not found in the library.');
  await expect(page.getByTestId('chat-no-sources')).toContainText(/\S/);
  await expect(page.getByTestId('chat-source')).toHaveCount(0);
});

test('AC-11 the Thai page uses Thai labels and links to Thai lessons for either question language', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'th'));
  await openReadyChat(page);
  await expect(page.getByTestId('chat-send')).toHaveAccessibleName(THAI);
  await expect(page.getByTestId('chat-context-lesson')).toContainText(ATTENTION.title.th);
  for (const question of ['กลไกความสนใจคืออะไร', 'What is attention?']) {
    const post = nextChatPost(page);
    await askAndWait(page, question);
    expect(bodyOf(await post).locale).toBe('th');
    await expect(linkIn(page.getByTestId('chat-source').last())).toHaveAttribute('href', /^\/th\/lessons\//);
  }
});

test('AC-11 removing the lesson chip stops the lesson from being sent', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  // The attached lesson alone must supply sections, even for words found nowhere.
  await askAndWait(page, 'zzqx qqzz');
  await expect(page.getByTestId('chat-source')).toHaveCount(1);

  const chip = page.getByTestId('chat-context-lesson');
  await chip.getByTestId('chat-context-remove').click();
  await expect(chip).toHaveCount(0);
  await page.getByTestId('chat-close').click();
  await openReadyChat(page);
  await expect(chip).toHaveCount(0);

  const post = nextChatPost(page);
  await askAndWait(page, 'wwkk jjvv');
  expect(bodyOf(await post).lessonId).toBeNull();
  await expect(page.getByTestId('chat-no-sources')).toBeVisible();
  await expect(page.getByTestId('chat-source')).toHaveCount(1);
});

test('AC-11 history is kept while the page lives, capped at 8 turns, and cleared by new or reload', async ({ page, request }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  const asked = [1, 2, 3, 4, 5, 6].map((turn) => `turn-${turn} about attention`);
  for (const question of asked.slice(0, 5)) await askAndWait(page, question);
  await page.getByTestId('chat-close').click();
  await openReadyChat(page);
  await expect(questions(page)).toHaveCount(5);

  const sixth = nextChatPost(page);
  await askAndWait(page, asked[5] ?? '');
  const history = bodyOf(await sixth).history;
  expect(history).toHaveLength(8);
  expect(history.filter((turn) => turn.role === 'user').map((turn) => turn.content)).toEqual(asked.slice(1, 5));
  expect(JSON.stringify(await lastModelRequest(request))).not.toContain('turn-1 ');

  await page.getByTestId('chat-context-lesson').getByTestId('chat-context-remove').click();
  await page.getByTestId('chat-new').click();
  await expect(page.getByTestId('chat-message')).toHaveCount(0);
  await expect(page.getByTestId('chat-context-lesson')).toBeVisible();
  const afterNew = nextChatPost(page);
  await askAndWait(page, 'fresh start');
  expect(bodyOf(await afterNew).history).toEqual([]);

  await page.reload();
  await openReadyChat(page);
  await expect(page.getByTestId('chat-message')).toHaveCount(0);
});

test('AC-11 keyboard: Shift+Enter breaks the line, Enter sends, Escape returns focus', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const opener = page.getByTestId('chat-open');
  await opener.focus();
  await page.keyboard.press('Enter');
  const input = page.getByTestId('chat-input');
  await expect(input).toBeEnabled();
  await input.fill('line one');
  await input.press('Shift+Enter');
  await input.pressSequentially('line two');
  await expect(input).toHaveValue('line one\nline two');
  await expect(page.getByTestId('chat-message')).toHaveCount(0);
  await input.press('Enter');
  await expect(questions(page)).toHaveCount(1);
  await expect(questions(page)).toContainText('line two');
  await expect(answers(page)).toHaveAttribute('data-state', 'done');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('chat-panel')).toBeHidden();
  await expect(opener).toBeFocused();
});

test('AC-11 closing the panel returns to the same reading position', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
  const position = await page.evaluate(() => window.scrollY);
  expect(position).toBeGreaterThan(0);
  const opener = page.getByTestId('chat-open');
  await opener.evaluate((element: HTMLElement) => element.focus({ preventScroll: true }));
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('chat-panel')).toBeVisible();
  await page.getByTestId('chat-close').click();
  await expect(page.getByTestId('chat-panel')).toBeHidden();
  await expect(opener).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(position);
});

test('AC-11 @desktop the panel opens beside the page', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const box = await (await openChat(page)).boundingBox();
  expect(box?.width).toBeLessThan(1440 / 2);
});

test('AC-11 @mobile the panel fills the screen', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const panel = await openChat(page);
  await expect.poll(async () => (await panel.boundingBox())?.width).toBeGreaterThanOrEqual(389);
  await expect.poll(async () => (await panel.boundingBox())?.height).toBeGreaterThanOrEqual(840);
});

test('AC-11 blank input is not sent and markup in a question stays text', async ({ page, request }) => {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.goto(lessonPath(DOT_PRODUCT, 'en'));
  await openReadyChat(page);
  const before = await mockStats(request);
  await page.getByTestId('chat-input').fill('   ');
  await page.getByTestId('chat-input').press('Enter');

  const payload = '<img src="x-injected" onerror="alert(1)">';
  await askAndWait(page, payload);
  await expect(questions(page)).toHaveCount(1);
  await expect(questions(page)).toContainText(payload);
  await expect(page.locator('img[src="x-injected"]')).toHaveCount(0);
  expect((await mockStats(request)).requests).toBe(before.requests + 1);
  expect(dialogs).toEqual([]);
});

test('AC-13 the answer arrives in parts; stop keeps them, restores the question and aborts upstream', async ({ page, request }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  const question = '[mock:slow] attention';
  const started = page.waitForResponse('**/api/chat');
  await ask(page, question);
  await started;
  const answer = answers(page).last();
  await expect(answer).toHaveAttribute('data-state', 'streaming');
  await expect(answer).toContainText(/\S/);
  const partial = (await answer.innerText()).trim().slice(0, 4);
  const before = await mockStats(request);

  await page.getByTestId('chat-stop').click();
  await expect(answer).toHaveAttribute('data-state', 'stopped');
  await expect(answer).toContainText(partial);
  await expect(page.getByTestId('chat-stop')).toBeHidden();
  await expect(page.getByTestId('chat-input')).toHaveValue(question);
  await expect.poll(async () => (await mockStats(request)).aborted).toBeGreaterThan(before.aborted);

  const retry = nextChatPost(page);
  await askAndWait(page, 'attention again');
  expect(bodyOf(await retry).history).toEqual([]);
});

test('AC-13 stop before the first part also reaches upstream and is not an error', async ({ page, request }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  const initial = await mockStats(request);
  await ask(page, '[mock:slow] attention');
  await expect.poll(async () => (await mockStats(request)).requests).toBe(initial.requests + 1);
  const before = await mockStats(request);
  await page.getByTestId('chat-stop').click();
  await expect(page.getByTestId('chat-input')).toHaveValue('[mock:slow] attention');
  await expect(page.getByTestId('chat-send')).toBeEnabled();
  await expect(page.getByTestId('chat-error')).toHaveCount(0);
  await expect.poll(async () => (await mockStats(request)).aborted).toBeGreaterThan(before.aborted);
});

test('AC-13 starting a new conversation while waiting aborts upstream', async ({ page, request }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  const initial = await mockStats(request);
  await ask(page, '[mock:slow] attention');
  await expect.poll(async () => (await mockStats(request)).requests).toBe(initial.requests + 1);
  const before = await mockStats(request);
  await page.getByTestId('chat-new').click();
  await expect(page.getByTestId('chat-message')).toHaveCount(0);
  await expect.poll(async () => (await mockStats(request)).aborted).toBeGreaterThan(before.aborted);
});

test('AC-13 a failure before the stream shows a safe error and keeps the question', async ({ page, health }) => {
  health.allowError(/status of 502.*\/api\/chat/);
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  const question = '[mock:fail-before-stream] attention';
  await ask(page, question);
  const error = page.getByTestId('chat-error');
  await expect(error).toHaveAttribute('data-code', 'upstream_error');
  await expect(error).toContainText(/\S/);
  await expect(error).not.toContainText(/127\.0\.0\.1|https?:|Bearer|CHAT_|18792|upstream_error/);
  await expect(page.getByTestId('chat-input')).toHaveValue(question);
  await expect(page.getByTestId('chat-stop')).toBeHidden();
  await expect(page.locator('[data-testid="chat-message"][data-state="done"][data-role="assistant"]')).toHaveCount(0);

  await askAndWait(page, 'attention');
});

test('AC-13 a failure mid-stream keeps the partial answer, restores the question and drops the turn', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  const question = '[mock:fail-mid-stream] attention';
  await ask(page, question);
  const answer = answers(page).last();
  await expect(answer).toHaveAttribute('data-state', 'error');
  await expect(answer).toContainText(/\S/);
  await expect(page.getByTestId('chat-error')).toHaveAttribute('data-code', 'upstream_error');
  await expect(page.getByTestId('chat-input')).toHaveValue(question);
  await expect(page.getByTestId('chat-sources')).toHaveCount(0);

  const retry = nextChatPost(page);
  await askAndWait(page, 'attention');
  expect(bodyOf(await retry).history).toEqual([]);
});

test('AC-13 a network failure is reported as such and keeps the question', async ({ page, health }) => {
  health.allowError(/ERR_FAILED/);
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await page.route('**/api/chat', (route) => route.abort());
  await ask(page, 'attention');
  await expect(page.getByTestId('chat-error')).toHaveAttribute('data-code', 'network');
  await expect(page.getByTestId('chat-input')).toHaveValue('attention');
});

test.describe('slow model', () => {
  test.use({ baseURL: TIMEOUT_URL });

  test('AC-13 a model that does not answer in time shows a timeout and keeps the question', async ({ page, health }) => {
    health.allowError(/status of 504.*\/api\/chat/);
    await page.goto(lessonPath(ATTENTION, 'en'));
    await openReadyChat(page);
    await ask(page, '[mock:slow] attention');
    await expect(page.getByTestId('chat-error')).toHaveAttribute('data-code', 'upstream_timeout');
    await expect(page.getByTestId('chat-input')).toHaveValue('[mock:slow] attention');
    await expect(page.getByTestId('chat-send')).toBeEnabled();
  });
});
