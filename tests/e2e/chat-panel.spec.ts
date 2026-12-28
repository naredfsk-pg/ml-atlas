// Context chips, clearing, unanswered questions and source links in the chat panel (contract section 9).
import type { ChatRequest } from '../../src/contracts/chat.ts';
import { LOCALES, type Locale } from '../../src/contracts/core.ts';
import type { Page, Request } from '@playwright/test';
import { answers, ask, askAndWait, mockStats, openReadyChat, questions } from './chat-support.ts';
import { CHAT_URL } from './env.ts';
import { ATTENTION, DOT_PRODUCT, lessonPath } from './fixtures.ts';
import { expect, linkIn, mountViz, test } from './support.ts';

test.use({ baseURL: CHAT_URL });

const CLEAR_LABEL: Record<Locale, string> = { th: 'ล้างบทสนทนา', en: 'Clear chat' };

const nextChatPost = (page: Page): Promise<Request> =>
  page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/chat'));
const bodyOf = (request: Request): ChatRequest => request.postDataJSON() as ChatRequest;

test('AC-11 removing the lesson chip moves focus to the question box and Escape still closes', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await page.getByTestId('chat-context-lesson').getByTestId('chat-context-remove').click();
  await expect(page.getByTestId('chat-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('chat-panel')).toBeHidden();
  await expect(page.getByTestId('chat-open')).toBeFocused();
});

test('AC-12 removing the simulation values moves focus to the question box', async ({ page }) => {
  await attachSimulationStep(page);
  await page.getByTestId('chat-context-snapshot').getByTestId('chat-context-remove').click();
  await expect(page.getByTestId('chat-context-snapshot')).toHaveCount(0);
  await expect(page.getByTestId('chat-input')).toBeFocused();
});

test('AC-11 a removed lesson can be attached again without losing the conversation', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await askAndWait(page, 'attention');
  const attach = page.getByTestId('chat-attach-lesson');
  await expect(attach).toBeHidden();

  await page.getByTestId('chat-context-lesson').getByTestId('chat-context-remove').click();
  await expect(attach).toBeVisible();
  await attach.click();
  await expect(page.getByTestId('chat-context-lesson')).toContainText(ATTENTION.title.en);
  await expect(attach).toBeHidden();
  await expect(page.getByTestId('chat-message')).toHaveCount(2);
  const post = nextChatPost(page);
  await askAndWait(page, 'again');
  expect(bodyOf(await post).lessonId).toBe('attention');
});

for (const locale of LOCALES) {
  test(`AC-11 [${locale}] clear chat says what it does and is disabled with nothing to clear`, async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, locale));
    await openReadyChat(page);
    const clear = page.getByTestId('chat-new');
    await expect(clear).toHaveAccessibleName(CLEAR_LABEL[locale]);
    await expect(clear).toBeDisabled();
    await expect(page.getByTestId('chat-undo-new')).toBeHidden();
    await askAndWait(page, 'attention');
    await expect(clear).toBeEnabled();
  });
}

test('AC-11 clearing can be undone: messages, chips and draft come back', async ({ page }) => {
  await attachSimulationStep(page);
  await askAndWait(page, 'why this step');
  await page.getByTestId('chat-context-lesson').getByTestId('chat-context-remove').click();
  await page.getByTestId('chat-input').fill('half written question');

  await page.getByTestId('chat-new').click();
  await expect(page.getByTestId('chat-message')).toHaveCount(0);
  await expect(page.getByTestId('chat-context-snapshot')).toHaveCount(0);
  await expect(page.getByTestId('chat-input')).toHaveValue('');

  await expect(page.getByTestId('chat-undo-new')).toBeVisible();
  await page.getByTestId('chat-undo-new').click();
  await expect(page.getByTestId('chat-message')).toHaveCount(2);
  await expect(questions(page)).toContainText('why this step');
  await expect(page.getByTestId('chat-context-snapshot')).toBeVisible();
  await expect(page.getByTestId('chat-context-lesson')).toHaveCount(0);
  await expect(page.getByTestId('chat-input')).toHaveValue('half written question');

  const post = nextChatPost(page);
  await askAndWait(page, 'follow up');
  expect(bodyOf(await post).history.map((turn) => turn.role)).toEqual(['user', 'assistant']);
});

test('AC-11 sending a new question withdraws the undo', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await askAndWait(page, 'attention');
  await page.getByTestId('chat-new').click();
  await expect(page.getByTestId('chat-undo-new')).toBeVisible();
  await askAndWait(page, 'a different question');
  await expect(page.getByTestId('chat-undo-new')).toBeHidden();
  await expect(questions(page)).toHaveCount(1);
});

const UNDO_LABEL: Record<Locale, string> = { th: 'เลิกทำ', en: 'Undo' };

for (const locale of LOCALES) {
  test(`AC-11 [${locale}] the way back after clearing is labelled undo`, async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, locale));
    await openReadyChat(page);
    await askAndWait(page, 'attention');
    await page.getByTestId('chat-new').click();
    await expect(page.getByTestId('chat-undo-new')).toHaveAccessibleName(UNDO_LABEL[locale]);
  });
}

test('AC-11 undo keeps what was typed after clearing and brings the conversation back', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await askAndWait(page, 'first question');
  await page.getByTestId('chat-input').fill('old draft');
  await page.getByTestId('chat-new').click();
  await page.getByTestId('chat-input').fill('typed after clearing');
  await page.getByTestId('chat-undo-new').click();

  await expect(page.getByTestId('chat-message')).toHaveCount(2);
  await expect(questions(page)).toContainText('first question');
  await expect(page.getByTestId('chat-context-lesson')).toBeVisible();
  await expect(page.getByTestId('chat-input')).toHaveValue('typed after clearing');
});

test('AC-12 undo keeps the step asked about after clearing', async ({ page }) => {
  await attachSimulationStep(page);
  const chip = page.getByTestId('chat-context-snapshot');
  await expect(chip).toContainText('2/3');
  await askAndWait(page, 'why this step');
  await page.getByTestId('chat-new').click();
  // The full-screen panel covers the simulation, so close it before moving on a step.
  await page.getByTestId('chat-close').click();
  const sim = page.getByTestId('viz-weighted-sum');
  await sim.getByTestId('sim-next').click();
  await sim.getByTestId('sim-ask-step').click();
  await expect(chip).toContainText('3/3');

  await page.getByTestId('chat-undo-new').click();
  await expect(page.getByTestId('chat-message')).toHaveCount(2);
  await expect(chip).toContainText('3/3');
  const post = nextChatPost(page);
  await askAndWait(page, 'and this one');
  expect(bodyOf(await post).snapshot?.stepIndex).toBe(2);
});

test('AC-11 turning the phone with the panel open keeps the conversation, draft and focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await askAndWait(page, 'attention');
  const input = page.getByTestId('chat-input');
  await input.fill('half a question');

  for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await expect(page.getByTestId('chat-panel')).toBeVisible();
    await expect(page.getByTestId('chat-message')).toHaveCount(2);
    await expect(input).toHaveValue('half a question');
    await expect(input).toBeFocused();
  }
  await askAndWait(page, 'still works');
});

test('AC-13 clearing while an answer is arriving stops it, and undo brings back what had arrived', async ({
  page, request,
}) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  const { aborted } = await mockStats(request);
  const question = '[mock:slow] attention';
  await ask(page, question);
  await expect(answers(page)).toContainText('ส่วนที่ 1');
  await page.getByTestId('chat-new').click();
  await expect(page.getByTestId('chat-message')).toHaveCount(0);
  await expect.poll(async () => (await mockStats(request)).aborted).toBeGreaterThan(aborted);

  await page.getByTestId('chat-undo-new').click();
  await expect(questions(page)).toHaveCount(1);
  await expect(answers(page)).toHaveAttribute('data-state', 'stopped');
  await expect(answers(page)).toContainText('ส่วนที่ 1');
  await expect(page.getByTestId('chat-input')).toHaveValue(question);
});

test('AC-13 a question that got no answer at all leaves the log and waits in the box', async ({ page, health }) => {
  health.allowError(/status of 502.*\/api\/chat/);
  health.allowError(/ERR_FAILED/);
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await askAndWait(page, 'attention');
  const input = page.getByTestId('chat-input');
  const expectOnlyTheAnsweredRound = async (restored: string): Promise<void> => {
    await expect(input).toHaveValue(restored);
    await expect(questions(page)).toHaveCount(1);
    await expect(answers(page)).toHaveCount(1);
  };

  const slow = '[mock:slow] attention';
  await ask(page, slow);
  await page.getByTestId('chat-stop').click();
  await expectOnlyTheAnsweredRound(slow);

  const failing = '[mock:fail-before-stream] attention';
  await ask(page, failing);
  await expect(page.getByTestId('chat-error')).toHaveAttribute('data-code', 'upstream_error');
  await expectOnlyTheAnsweredRound(failing);

  await page.route('**/api/chat', (route) => route.abort());
  await ask(page, 'attention offline');
  await expect(page.getByTestId('chat-error')).toHaveAttribute('data-code', 'network');
  await expectOnlyTheAnsweredRound('attention offline');
});

test('AC-11 a source in another lesson opens a new tab and keeps the conversation', async ({ page, context }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await page.getByTestId('chat-context-lesson').getByTestId('chat-context-remove').click();
  const answer = await askAndWait(page, 'What is a dot product?');
  const source = page.getByTestId('chat-source').first();
  const link = linkIn(source);
  const target = new RegExp(`${lessonPath(DOT_PRODUCT, 'en')}(#[a-z0-9-]+)?$`);
  await expect(link).toHaveAttribute('href', target);
  await expect
    .poll(async () => `${await source.textContent()} ${await link.getAttribute('aria-label')} ${await link.getAttribute('title')}`)
    .toMatch(/new tab|new window/i);
  await page.getByTestId('chat-input').fill('unsent draft');

  for (const cited of [link, answer.locator('a').filter({ hasText: /^\[S1\]$/ }).first()]) {
    const opened = page.waitForEvent('popup', { timeout: 5_000 });
    await cited.click();
    const tab = await opened;
    await expect(tab).toHaveURL(target);
    await tab.close();
  }
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'en')}$`));
  await expect(page.getByTestId('chat-message')).toHaveCount(2);
  await expect(page.getByTestId('chat-input')).toHaveValue('unsent draft');
  expect(context.pages()).toHaveLength(1);
});

test('AC-11 a source in the lesson being read stays in this tab', async ({ page, context }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await openReadyChat(page);
  await askAndWait(page, 'attention');
  await linkIn(page.getByTestId('chat-source').first()).click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'en')}(#[a-z0-9-]+)?$`));
  await expect(page.getByTestId('chat-message')).toHaveCount(2);
  expect(context.pages()).toHaveLength(1);
});

async function attachSimulationStep(page: Page): Promise<void> {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const sim = await mountViz(page, 'weighted-sum');
  await sim.getByTestId('sim-next').click();
  await expect(page.locator('html')).toHaveAttribute('data-chat', 'ready');
  await sim.getByTestId('sim-ask-step').click();
  await expect(page.getByTestId('chat-context-snapshot')).toBeVisible();
  await expect(page.getByTestId('chat-input')).toBeEnabled();
}
