import type { Locator, Page } from '@playwright/test';
import { LOCALES } from '../../src/contracts/core.ts';
import { openReadyChat, askAndWait } from './chat-support.ts';
import { CHAT_URL } from './env.ts';
import { ATTENTION, TRANSFORMER, lessonPath, pageTypes, type PageType } from './fixtures.ts';
import {
  NOT_FOUND_ERROR, expect, expectNoHorizontalOverflow, linkIn, mountViz, openPageType, openSettledAttention, test,
} from './support.ts';

test.use({ viewport: { width: 360, height: 740 } });

for (const locale of LOCALES) {
  const extraPages: readonly PageType[] = [
    { name: 'ml track', path: `/${locale}/learn/ml/`, status: 200, ready: 'lesson-link' },
    { name: 'empty advanced track', path: `/${locale}/learn/advanced-llm/`, status: 200, ready: 'track-empty' },
    { name: 'last lesson', path: lessonPath(TRANSFORMER, locale), status: 200, ready: 'lesson-title' },
    { name: 'blank search', path: `/${locale}/search/`, status: 200, ready: 'search-input' },
    { name: 'long query', path: `/${locale}/search/?q=${'x'.repeat(300)}`, status: 200, ready: 'search-empty' },
  ];
  for (const type of [...pageTypes(locale), ...extraPages]) {
    test(`AC-06 [${locale}] no horizontal page overflow at 360px: ${type.name}`, async ({ page, health }) => {
      await openPageType(page, health, type);
      await expectNoHorizontalOverflow(page);
    });
  }
}

test('AC-06 no horizontal page overflow at 360px: root 404', async ({ page, health }) => {
  health.allowError(NOT_FOUND_ERROR);
  await page.goto('/no-such-page');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('AC-06 no horizontal page overflow at 360px: expanded diagram dialog', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'th'));
  const viz = await mountViz(page, 'attention-flow');
  await viz.getByTestId('diagram-expand').filter({ visible: true }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test.describe('chat panel', () => {
  test.use({ baseURL: CHAT_URL });

  test('AC-06 no horizontal page overflow at 360px: chat panel with an answer', async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, 'th'));
    await openReadyChat(page);
    await askAndWait(page, `กลไกความสนใจ ${'ยาว'.repeat(100)} ${'x'.repeat(200)}`);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('side panel', () => {
  test.use({ baseURL: CHAT_URL });

  for (const width of [768, 1024, 1280, 1440]) {
    test(`AC-06 @desktop the assistant does not cover the reading column at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openSettledAttention(page);
      const panel = await openReadyChat(page);
      // A tablet may use the full-screen panel instead; from 1024px the requirement is a panel beside the text.
      if (width < 1024 && (await panel.evaluate((element) => element.matches(':modal')))) return;
      const columns = [page.getByRole('article'), page.getByTestId('viz-attention-flow'), page.getByTestId('viz-weighted-sum')];
      for (const column of columns) {
        await expect
          .poll(async () => {
            const [text, side] = [await column.boundingBox(), await panel.boundingBox()];
            return (text?.x ?? 0) + (text?.width ?? Infinity) - (side?.x ?? 0);
          }, { message: 'px of the column behind the panel' })
          .toBeLessThanOrEqual(0.5);
      }
      await expectNoHorizontalOverflow(page);
    });
  }

  test('AC-06 send and stop can be reached on a short landscape screen', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(lessonPath(ATTENTION, 'th'));
    const sim = await mountViz(page, 'weighted-sum');
    await sim.getByTestId('sim-next').click();
    await expect(page.locator('html')).toHaveAttribute('data-chat', 'ready');
    // Both context chips attached is the tallest the panel gets.
    await sim.getByTestId('sim-ask-step').click();
    await page.getByTestId('chat-input').fill('[mock:slow] attention');
    await expectReachable(page.getByTestId('chat-send'));
    await page.getByTestId('chat-send').click();
    await expectReachable(page.getByTestId('chat-stop'));
    await page.getByTestId('chat-stop').click();
  });
});

test.describe('touch targets', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('AC-06 @mobile the language switch is at least 44px', async ({ page }) => {
    await page.goto('/th/');
    for (const testid of ['lang-switch-th', 'lang-switch-en']) await expectTouchTargets(page, page.getByTestId(testid));
  });

  test('AC-06 @mobile track links on the home page and in the sidebar are at least 44px', async ({ page }) => {
    await page.goto('/th/');
    await expectTouchTargets(page, page.getByTestId('track-link').filter({ visible: true }));
    await page.goto('/th/learn/llm/');
    await page.getByTestId('nav-toggle').click();
    await expectTouchTargets(page, page.getByTestId('nav-sidebar').getByTestId('track-link'));
  });

  test.describe('assistant', () => {
    test.use({ baseURL: CHAT_URL });

    test('AC-06 @mobile chat source links are at least 44px', async ({ page }) => {
      await page.goto(lessonPath(ATTENTION, 'th'));
      await openReadyChat(page);
      await askAndWait(page, ATTENTION.title.th);
      await expectTouchTargets(page, linkIn(page.getByTestId('chat-source').first()));
    });
  });
});

async function expectTouchTargets(page: Page, targets: Locator): Promise<void> {
  await expect(targets.first()).toBeVisible();
  const small: string[] = [];
  for (const target of await targets.all()) {
    const box = await target.boundingBox();
    // 0.5px of slack for sub-pixel layout.
    if (!box || box.width < 43.5 || box.height < 43.5) {
      small.push(`${await target.innerText()}: ${box?.width.toFixed(1)}x${box?.height.toFixed(1)}`);
    }
  }
  expect(small, `targets under 44px on ${page.url()}`).toEqual([]);
}

/** Scrolls only what a reader could scroll (not clipped containers), then checks the control is really on top. */
async function expectReachable(target: Locator): Promise<void> {
  await expect(target).toBeAttached();
  await expect
    .poll(() => target.evaluate((element) => {
      for (let node = element.parentElement; node; node = node.parentElement) {
        if (!/auto|scroll/.test(getComputedStyle(node).overflowY)) continue;
        const [inner, outer] = [element.getBoundingClientRect(), node.getBoundingClientRect()];
        node.scrollTop += Math.max(0, inner.bottom - outer.bottom);
      }
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return box.top >= 0 && box.bottom <= window.innerHeight && element.contains(hit);
    }), { message: 'control is inside the window and not covered' })
    .toBe(true);
}
