import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { LOCALES } from '../../src/contracts/core.ts';
import { askAndWait, openChat, openReadyChat } from './chat-support.ts';
import { CHAT_URL } from './env.ts';
import { ATTENTION, lessonPath, pageTypes } from './fixtures.ts';
import { NOT_FOUND_ERROR, expect, mountViz, openPageType, test } from './support.ts';

for (const locale of LOCALES) {
  for (const type of pageTypes(locale)) {
    test(`AC-14 axe [${locale}] ${type.name}`, async ({ page, health }) => {
      await openPageType(page, health, type);
      await expectNoViolations(page);
    });
  }

  test(`AC-06 axe [${locale}] open diagram dialog`, async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, locale));
    const viz = await mountViz(page, 'attention-flow');
    await viz.getByTestId('diagram-expand').filter({ visible: true }).click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await expectNoViolations(page);
  });

  test(`AC-13 axe [${locale}] chat panel in read mode`, async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, locale));
    await openChat(page);
    await expect(page.getByTestId('chat-status')).toHaveAttribute('data-mode', 'off');
    await expectNoViolations(page);
  });

  test.describe(`chat ready ${locale}`, () => {
    test.use({ baseURL: CHAT_URL });

    test(`AC-11 axe [${locale}] open chat panel with an answer and sources`, async ({ page }) => {
      await page.goto(lessonPath(ATTENTION, locale));
      await openReadyChat(page);
      await askAndWait(page, ATTENTION.title[locale]);
      await expect(page.getByTestId('chat-sources')).toBeVisible();
      await expectNoViolations(page);
    });
  });
}

test('AC-14 axe root 404', async ({ page, health }) => {
  health.allowError(NOT_FOUND_ERROR);
  await page.goto('/no-such-page');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await expectNoViolations(page);
});

async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map((node) => node.target.join(' ')) })),
  ).toEqual([]);
}
