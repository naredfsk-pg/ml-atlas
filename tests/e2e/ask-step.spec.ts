import type { Locator, Page } from '@playwright/test';
import type { ChatRequest } from '../../src/contracts/chat.ts';
import { LOCALES, type Locale } from '../../src/contracts/core.ts';
import { askAndWait, lastModelRequest, openReadyChat } from './chat-support.ts';
import { CHAT_URL } from './env.ts';
import { ASK_STEP_LABEL, ATTENTION, STEP_NAMES, lessonPath } from './fixtures.ts';
import { expect, mountViz, test } from './support.ts';

test.use({ baseURL: CHAT_URL });

// x1 = 73.3 gives p1 = 14.66 and output = 16.76, numbers that appear nowhere in the lessons.
const X1 = '73.3';
const OUTPUT = '16.76';

for (const locale of LOCALES) {
  test(`AC-12 [${locale}] ask about this step shows the latest step before sending and changes nothing`, async ({ page }) => {
    const posts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST') posts.push(request.url());
    });
    const sim = await openChangedSimulation(page, locale);
    const askStep = sim.getByTestId('sim-ask-step');
    await expect(askStep).toHaveText(ASK_STEP_LABEL[locale]);
    await askStep.click();

    await expect(page.getByTestId('chat-panel')).toBeVisible();
    const chip = page.getByTestId('chat-context-snapshot');
    for (const text of [STEP_NAMES[locale][2], X1, OUTPUT]) await expect(chip).toContainText(text);
    await expect(chip.getByTestId('chat-context-remove')).toBeVisible();
    await expect(page.getByTestId('chat-message')).toHaveCount(0);
    expect(posts).toEqual([]);
    await expectUnchanged(sim);
  });
}

test('AC-12 the question carries the snapshot shown in the chip', async ({ page, request }) => {
  const sim = await openChangedSimulation(page);
  await sim.getByTestId('sim-ask-step').click();
  await expect(page.getByTestId('chat-context-snapshot')).toContainText(OUTPUT);
  const post = page.waitForRequest((candidate) => candidate.method() === 'POST' && candidate.url().endsWith('/api/chat'));
  await askAndWait(page, 'Why this result?');

  const { snapshot, lessonId } = (await post).postDataJSON() as ChatRequest;
  expect(lessonId).toBe('attention');
  expect(snapshot).toMatchObject({ vizId: 'weighted-sum', stepIndex: 2, stepCount: 3, stepName: STEP_NAMES.en[2] });
  expect(snapshot?.inputs.map((entry) => entry.value)).toEqual([X1, '2', '3', '0.2', '0.3', '0.5']);
  expect(snapshot?.values.map((entry) => entry.value)).toEqual(['14.66', '0.6', '1.5', OUTPUT]);
  expect(JSON.stringify(await lastModelRequest(request))).toContain(OUTPUT);
  await expectUnchanged(sim);
});

test('AC-12 a removed snapshot is not sent', async ({ page, request }) => {
  const sim = await openChangedSimulation(page);
  await sim.getByTestId('sim-ask-step').click();
  const chip = page.getByTestId('chat-context-snapshot');
  await chip.getByTestId('chat-context-remove').click();
  await expect(chip).toHaveCount(0);
  await expect(page.getByTestId('chat-context-lesson')).toBeVisible();
  const post = page.waitForRequest((candidate) => candidate.method() === 'POST' && candidate.url().endsWith('/api/chat'));
  await askAndWait(page, 'Why this result?');
  expect(((await post).postDataJSON() as ChatRequest).snapshot).toBeNull();
  expect(JSON.stringify(await lastModelRequest(request))).not.toContain(OUTPUT);
});

test('AC-12 the chip is a copy and asking again replaces it', async ({ page }) => {
  const sim = await openChangedSimulation(page);
  const askStep = sim.getByTestId('sim-ask-step');
  const chip = page.getByTestId('chat-context-snapshot');
  await askStep.click();
  await expect(chip).toContainText(OUTPUT);
  await page.getByTestId('chat-close').click();

  await sim.getByTestId('sim-reset').click();
  await openReadyChat(page);
  await expect(chip).toContainText(OUTPUT);
  await page.getByTestId('chat-close').click();

  await sim.getByTestId('sim-next').click();
  await sim.getByTestId('sim-next').click();
  await askStep.click();
  await expect(chip).toHaveCount(1);
  await expect(chip).toContainText('2.3');
  await expect(chip).not.toContainText(OUTPUT);
});

test('AC-12 asking while the simulation plays does not pause it', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(lessonPath(ATTENTION, 'en'));
  const sim = await mountViz(page, 'weighted-sum');
  await expect(page.locator('html')).toHaveAttribute('data-chat', 'ready');
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
  await sim.getByTestId('sim-play').click();
  await page.clock.runFor(1_100);
  await expect(sim.getByTestId('sim-step-index')).toHaveText('2 / 3');
  await sim.getByTestId('sim-ask-step').click();
  await page.clock.runFor(100);
  await expect(page.getByTestId('chat-context-snapshot')).toContainText(STEP_NAMES.en[1]);
  await expect(sim.getByTestId('sim-play')).toBeDisabled();
  await page.clock.runFor(1_100);
  await expect(sim.getByTestId('sim-step-index')).toHaveText('3 / 3');
});

async function openChangedSimulation(page: Page, locale: Locale = 'en'): Promise<Locator> {
  await page.goto(lessonPath(ATTENTION, locale));
  const sim = await mountViz(page, 'weighted-sum');
  await sim.getByTestId('sim-input-x1').fill(X1);
  await sim.getByTestId('sim-input-x1').press('Tab');
  await sim.getByTestId('sim-next').click();
  await sim.getByTestId('sim-next').click();
  await expect(sim.getByTestId('sim-value-output')).toHaveText(OUTPUT);
  return sim;
}

async function expectUnchanged(sim: Locator): Promise<void> {
  await expect(sim.getByTestId('sim-step-index')).toHaveText('3 / 3');
  await expect(sim.getByTestId('sim-input-x1')).toHaveValue(X1);
  await expect(sim.getByTestId('sim-value-output')).toHaveText(OUTPUT);
}
