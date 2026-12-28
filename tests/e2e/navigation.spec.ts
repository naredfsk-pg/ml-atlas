// Getting around in the middle of a lesson: small and short screens, the keyboard, and the panels that
// open over the text (contract sections 2, 9 and 12).
import type { Locator, Page } from '@playwright/test';
import { LOCALES, type Locale } from '../../src/contracts/core.ts';
import { openReadyChat } from './chat-support.ts';
import { CHAT_URL } from './env.ts';
import { other } from './fixtures.ts';
import {
  expect, expectClickable, expectNoHorizontalOverflow, mountViz, openSettledAttention, scrollPast, tabTo, test,
} from './support.ts';

const HEADER_MAX_HEIGHT = 61;
const LOG_NAME: Record<Locale, string> = { th: 'บทสนทนา', en: 'Conversation' };

for (const locale of LOCALES) {
  test(`AC-06 [${locale}] at 320px the header stays one row and nothing covers the controls`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openSettledAttention(page, locale);
    await scrollPast(page, 'weighted-sum');
    const header = await page.getByRole('banner').boundingBox();
    expect.soft(header?.height, 'header height').toBeLessThanOrEqual(HEADER_MAX_HEIGHT);
    await expectNoHorizontalOverflow(page);
    for (const testid of ['toc-toggle', 'chat-open', 'lang-switch-th', 'lang-switch-en', 'nav-toggle']) {
      await expectClickable(page.getByTestId(testid));
    }
    await page.getByTestId('nav-toggle').click();
    await expectClickable(page.getByTestId('nav-sidebar').getByRole('link').first());
  });

  test(`AC-14 [${locale}] the first Tab in mid-lesson keeps the place for the language switch`, async ({ page }) => {
    await openSettledAttention(page, locale);
    await scrollPast(page, 'weighted-sum');
    await expect.poll(() => savedAnchor(page)).toBe('weighted-sum');
    const before = await scrollTop(page);
    await page.keyboard.press('Tab');
    // The position is saved a frame after a scroll, so give a wrong one the chance to be written.
    await nextFrames(page);
    expect(await scrollTop(page)).toBe(before);
    expect(await savedAnchor(page)).toBe('weighted-sum');

    await tabTo(page, page.getByTestId(`lang-switch-${other(locale)}`));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/${other(locale)}/lessons/attention/#weighted-sum$`));
    await expect(page.locator('h2[id="weighted-sum"]')).toBeInViewport();
  });
}

interface Disclosure {
  name: string;
  tag: '@mobile' | '@desktop';
  width: number;
  toggle: string;
  panel: string;
}

const DISCLOSURES: readonly Disclosure[] = [
  { name: 'contents', tag: '@mobile', width: 390, toggle: 'toc-toggle', panel: 'toc' },
  { name: 'contents', tag: '@desktop', width: 1024, toggle: 'toc-toggle', panel: 'toc' },
  { name: 'menu', tag: '@mobile', width: 390, toggle: 'nav-toggle', panel: 'nav-sidebar' },
];

for (const disclosure of DISCLOSURES) {
  const title = `AC-06 ${disclosure.tag} the ${disclosure.name} panel at ${disclosure.width}px`;

  test(`${title} can be reached from its button with Tab`, async ({ page }) => {
    const { toggle, panel } = await openPanel(page, disclosure);
    await toggle.focus();
    const first = panel.getByRole('link').first();
    await tabTo(page, first);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expectClickable(first);
  });

  test(`${title} closes when focus moves past it, and hides nothing focused`, async ({ page }) => {
    const { toggle, panel } = await openPanel(page, disclosure);
    await panel.getByRole('link').last().focus();
    await page.keyboard.press('Tab');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expectClickable(page.locator(':focus'));
  });

  test(`${title} closes with Escape from inside and returns to its button`, async ({ page }) => {
    const { toggle, panel } = await openPanel(page, disclosure);
    await panel.getByRole('link').first().focus();
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });

  test(`${title} closes with Escape when focus is on nothing`, async ({ page }) => {
    const { toggle } = await openPanel(page, disclosure);
    // Safari does not focus a button that is clicked, which leaves the key press on the page itself.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test(`${title} closes on a press outside it`, async ({ page, hasTouch }) => {
    const { toggle, panel } = await openPanel(page, disclosure);
    const box = await panel.boundingBox();
    const view = page.viewportSize();
    if (!box || !view) throw new Error('panel and viewport must have a size');
    const below = box.y + box.height + 30;
    expect(below, 'there is room under the panel to press').toBeLessThan(view.height);
    const url = page.url();
    // The right-hand page margin holds no link.
    if (hasTouch) await page.touchscreen.tap(view.width - 4, below);
    else await page.mouse.click(view.width - 4, below);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(page.url()).toBe(url);
  });
}

test.describe('with the assistant beside the text', () => {
  test.use({ baseURL: CHAT_URL, viewport: { width: 1280, height: 800 } });

  for (const locale of LOCALES) {
    test(`AC-02 @desktop [${locale}] at 1280px the contents stay reachable and lead to a clear heading`, async ({
      page,
    }) => {
      await openSettledAttention(page, locale);
      const panel = await openReadyChat(page);
      await scrollPast(page, 'weighted-sum');
      const toggle = page.getByTestId('toc-toggle');
      await expectClickable(toggle);
      await toggle.click();
      const link = page.getByTestId('toc').locator('a[href$="#overview"]');
      await expectClickable(link);
      await link.click();
      const heading = page.locator('h2[id="overview"]');
      await expectClickable(heading);
      await expect(panel).toBeVisible();
    });
  }
});

test.describe('on a short screen', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  for (const locale of LOCALES) {
    test(`AC-14 [${locale}] at 844x390 the header stays on top and switching language keeps the section`, async ({
      page,
    }) => {
      await openSettledAttention(page, locale);
      await scrollPast(page, 'weighted-sum');
      await expect.poll(() => savedAnchor(page)).toBe('weighted-sum');
      await expect.poll(async () => (await page.getByRole('banner').boundingBox())?.y).toBeCloseTo(0, 0);
      // The contents bar gives its height back to the text here (section 12).
      await expect(page.getByTestId('toc-toggle')).not.toBeInViewport();
      const switcher = page.getByTestId(`lang-switch-${other(locale)}`);
      await expectClickable(switcher);
      await switcher.click();
      await expect(page).toHaveURL(new RegExp(`/${other(locale)}/lessons/attention/#weighted-sum$`));
      await expect(page.locator('h2[id="weighted-sum"]')).toBeInViewport();
    });
  }

  test('AC-06 at 844x390 the menu opens in view from the middle of a lesson', async ({ page }) => {
    await openSettledAttention(page);
    await scrollPast(page, 'weighted-sum');
    const toggle = page.getByTestId('nav-toggle');
    await expectClickable(toggle);
    await toggle.click();
    await expectClickable(page.getByTestId('nav-sidebar').getByRole('link').first());
  });

  test.describe('assistant', () => {
    test.use({ baseURL: CHAT_URL });

    for (const locale of LOCALES) {
      test(`AC-11 [${locale}] at 844x390 the assistant takes the screen and leaves room to read`, async ({ page }) => {
        // The tallest header the panel can have: the warning that the model is outside this machine.
        await page.route('**/api/chat/status', (route) => route.fulfill({ json: { mode: 'ready', external: true } }));
        await openSettledAttention(page, locale);
        await mountViz(page, 'weighted-sum');
        await scrollPast(page, 'weighted-sum');
        const panel = await openReadyChat(page);
        await expect(page.getByTestId('chat-external-notice')).toBeVisible();
        await expect(page.getByTestId('chat-context-lesson')).toBeVisible();
        await page.getByTestId('chat-input').fill('attention');

        expect.soft(await panel.evaluate((element) => element.matches(':modal')), 'modal').toBe(true);
        expect.soft(await panel.boundingBox()).toEqual({ x: 0, y: 0, width: 844, height: 390 });
        const send = page.getByTestId('chat-send');
        await expect.soft(send).toBeInViewport({ ratio: 1 });
        await expectClickable(send);
        const log = panel.getByRole('list', { name: LOG_NAME[locale] });
        expect((await log.boundingBox())?.height, 'height left for the conversation').toBeGreaterThanOrEqual(130);
      });
    }
  });
});

async function openPanel(page: Page, disclosure: Disclosure): Promise<{ toggle: Locator; panel: Locator }> {
  await page.setViewportSize({ width: disclosure.width, height: 844 });
  await openSettledAttention(page);
  await scrollPast(page, 'weighted-sum');
  const [toggle, panel] = [page.getByTestId(disclosure.toggle), page.getByTestId(disclosure.panel)];
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  return { toggle, panel };
}

const scrollTop = (page: Page): Promise<number> => page.evaluate(() => window.scrollY);

const nextFrames = (page: Page): Promise<void> =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

const savedAnchor = (page: Page): Promise<string | null | undefined> =>
  page.evaluate(() => {
    const saved = localStorage.getItem('ml-atlas:progress');
    return (JSON.parse(saved ?? 'null') as { recent?: { anchor: string | null }[] } | null)?.recent?.[0]?.anchor;
  });
