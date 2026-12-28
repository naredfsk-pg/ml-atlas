// Read mode and every state in which chat cannot be used.
import type { Page } from '@playwright/test';
import { LOCALES } from '../../src/contracts/core.ts';
import { openChat } from './chat-support.ts';
import { CHAT_URL, UNCONFIGURED_URL } from './env.ts';
import { ATTENTION, lessonPath, pageTypes } from './fixtures.ts';
import { expect, mountViz, openPageType, test } from './support.ts';

for (const locale of LOCALES) {
  test(`AC-13 [${locale}] read mode: every page offers chat and reports it as off`, async ({ page, health }) => {
    for (const type of pageTypes(locale)) {
      await openPageType(page, health, type);
      await openChat(page);
      await expectUnavailable(page, 'off');
      await page.getByTestId('chat-close').click();
      await expect(page.getByTestId('chat-panel')).toBeHidden();
    }
  });
}

test('AC-13 read mode: reading, simulation and search work and nothing is posted', async ({ page }) => {
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') posts.push(request.url());
  });
  await page.goto(lessonPath(ATTENTION, 'en'));
  await expectAskStepHidden(page, 'off');
  await openChat(page);
  await page.getByTestId('chat-close').click();
  const sim = await mountViz(page, 'weighted-sum');
  await sim.getByTestId('sim-next').click();
  await expect(sim.getByTestId('sim-value-p1')).toHaveText('0.2');
  await page.goto('/en/search/?q=ATTN');
  await expect(page.getByTestId('search-result').first()).toHaveAttribute('data-lesson-id', 'attention');
  expect(posts).toEqual([]);
});

test.describe('no model configured', () => {
  test.use({ baseURL: UNCONFIGURED_URL });

  test('AC-13 chat mode without a model says so and the site stays readable', async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, 'th'));
    await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title.th);
    await expectAskStepHidden(page, 'unconfigured');
    await openChat(page);
    await expectUnavailable(page, 'unconfigured');
  });
});

test.describe('status responses', () => {
  test.use({ baseURL: CHAT_URL });

  // The status is stubbed: a real external endpoint must never be contacted by tests.
  test('AC-13 an external model is announced in the panel', async ({ page }) => {
    await page.route('**/api/chat/status', (route) => route.fulfill({ json: { mode: 'ready', external: true } }));
    await page.goto(lessonPath(ATTENTION, 'en'));
    await openChat(page);
    await expect(page.getByTestId('chat-external-notice')).toContainText(/\S/);
  });

  test('AC-13 an unreachable chat service is reported and reading still works', async ({ page, health }) => {
    health.allowError(/ERR_FAILED.*\/api\/chat\/status/);
    await page.route('**/api/chat/status', (route) => route.abort());
    await page.goto(lessonPath(ATTENTION, 'en'));
    await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title.en);
    await expectAskStepHidden(page, 'unreachable');
    await openChat(page);
    await expectUnavailable(page, 'unreachable');
  });
});

async function expectUnavailable(page: Page, mode: 'off' | 'unconfigured' | 'unreachable'): Promise<void> {
  const status = page.getByTestId('chat-status');
  await expect(status).toHaveAttribute('data-mode', mode);
  await expect(status).toBeVisible();
  await expect(status).toContainText(/\S/);
  // Only the status and the close button remain (section 9).
  await expect(page.getByTestId('chat-close')).toBeVisible();
  for (const testid of [
    'chat-input', 'chat-send', 'chat-new', 'chat-context-lesson', 'chat-context-snapshot', 'chat-attach-lesson',
  ]) await expect(page.getByTestId(testid), testid).toBeHidden();
  // The input hint has no testid; both languages of it name the Enter key and no status message does.
  await expect(page.getByTestId('chat-panel')).not.toContainText('Enter', { useInnerText: true });
}

/** The button must exist (so this cannot pass with a missing feature) and be hidden. */
async function expectAskStepHidden(page: Page, mode: string): Promise<void> {
  const sim = await mountViz(page, 'weighted-sum');
  await expect(page.locator('html')).toHaveAttribute('data-chat', mode);
  await expect(sim.getByTestId('sim-ask-step')).toHaveCount(1);
  await expect(sim.getByTestId('sim-ask-step')).toBeHidden();
}
