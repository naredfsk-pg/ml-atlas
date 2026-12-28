import type { Page } from '@playwright/test';
import { LOCALES, TRACKS, type Locale } from '../../src/contracts/core.ts';
import { ATTENTION, DOT_PRODUCT, TRANSFORMER, lessonPath, other, pageTypes, type FixtureLesson } from './fixtures.ts';
import { expect, headingText, linkIn, NOT_FOUND_ERROR, openPageType, openSettledAttention, scrollPast, test } from './support.ts';

for (const locale of LOCALES) {
  test(`AC-02 [${locale}] direct URL with anchor shows equations, code and table, also after refresh`, async ({ page }) => {
    const response = await page.goto(`${lessonPath(ATTENTION, locale)}#limits`);
    expect(response?.status()).toBe(200);
    await expectFullLesson(page, locale);

    const reloaded = await page.reload();
    expect(reloaded?.status()).toBe(200);
    await expectFullLesson(page, locale);
  });

  test(`AC-02 [${locale}] every page type loads by direct URL and after refresh`, async ({ page, health }) => {
    for (const type of pageTypes(locale)) {
      await openPageType(page, health, type);
      const reloaded = await page.reload();
      expect(reloaded?.status(), type.path).toBe(type.status);
      await expect(page.getByTestId(type.ready).filter({ visible: true }).first()).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
    }
  });

  test(`AC-02 [${locale}] missing, draft and wrong-language slugs return the localized 404`, async ({ page, health }) => {
    health.allowError(NOT_FOUND_ERROR);
    const wrongLanguageSlug = DOT_PRODUCT.slug[other(locale)];
    for (const slug of ['no-such-lesson', 'lora', wrongLanguageSlug]) {
      const response = await page.goto(`/${locale}/lessons/${slug}/`);
      expect(response?.status(), slug).toBe(404);
      await expect(page.getByTestId('not-found')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      const reloaded = await page.reload();
      expect(reloaded?.status(), slug).toBe(404);
      await expect(page.getByTestId('not-found')).toBeVisible();
    }
  });

  test(`AC-02 [${locale}] home lists the four tracks in order and tracks list only published lessons`, async ({ page }) => {
    await page.goto(`/${locale}/`);
    const trackLinks = page.locator('main [data-testid="track-link"]:not([data-testid="nav-sidebar"] *)');
    await expect(trackLinks).toHaveCount(TRACKS.length);
    expect(await trackLinks.evaluateAll((links) => links.map((link) => link.getAttribute('data-track')))).toEqual([...TRACKS]);

    const expected: Record<string, readonly string[]> = {
      ml: ['dot-product'], 'deep-learning': [], llm: ['attention', 'transformer'], 'advanced-llm': [],
    };
    for (const track of TRACKS) {
      await page.goto(`/${locale}/learn/${track}/`);
      const lessons = page.locator('main [data-testid="lesson-link"]:not([data-testid="nav-sidebar"] *)');
      const ids = expected[track] ?? [];
      await expect(page.getByTestId('track-empty')).toHaveCount(ids.length === 0 ? 1 : 0);
      await expect(lessons).toHaveCount(ids.length);
      expect(await lessons.evaluateAll((links) => links.map((link) => link.getAttribute('data-lesson-id')))).toEqual(ids);
    }
  });
}

test('AC-02 unknown URLs outside a locale return the root 404 with both language links', async ({ page, health }) => {
  health.allowError(NOT_FOUND_ERROR);
  for (const path of ['/no-such-page', '/fr/lessons/attention/']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.locator('html')).toHaveAttribute('lang', 'th');
    await expect(page.getByTestId('not-found')).toBeVisible();
    await expect(page.locator('a[href="/th/"]').first()).toBeVisible();
    await expect(page.locator('a[href="/en/"]').first()).toBeVisible();
  }
});

test('AC-02 @desktop table of contents links jump to their heading', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const toc = page.getByTestId('toc');
  await expect(toc).toBeVisible();
  for (const anchor of ['overview', 'weighted-sum', 'limits']) {
    await toc.locator(`a[href$="#${anchor}"]`).click();
    await expect(page).toHaveURL(new RegExp(`#${anchor}$`));
    await expect(page.locator(`h2[id="${anchor}"], h3[id="${anchor}"]`)).toBeInViewport();
  }
});

test('AC-02 @mobile table of contents can be collapsed and reopened', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const toggle = page.getByTestId('toc-toggle');
  const link = page.getByTestId('toc').locator('a[href$="#limits"]');
  await expect(toggle).toBeVisible();
  const startedOpen = await link.isVisible();
  await toggle.click();
  await expect(link).toBeVisible({ visible: !startedOpen });
  if (startedOpen) await toggle.click();
  await link.click();
  await expect(page.locator('h2[id="limits"]')).toBeInViewport();
});

test('AC-02 @desktop the contents mark the section being read', async ({ page }) => {
  await openSettledAttention(page);
  const current = page.getByTestId('toc').locator('[aria-current="location"]');
  for (const anchor of ['weighted-sum', 'overview']) {
    await scrollPast(page, anchor);
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute('href', new RegExp(`#${anchor}$`));
  }
});

for (const [tag, width] of [['@mobile', 390], ['@desktop', 1024]] as const) {
  test(`AC-02 ${tag} at ${width}px the contents toggle stays under the header and names the section`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openSettledAttention(page);
    const toggle = page.getByTestId('toc-toggle');
    for (const anchor of ['weighted-sum', 'overview']) {
      const section = await headingText(page, anchor);
      await scrollPast(page, anchor);
      await expect(toggle).toBeInViewport({ ratio: 1 });
      await expect(toggle).toContainText(section);
      const header = await page.getByRole('banner').boundingBox();
      const gap = ((await toggle.boundingBox())?.y ?? 0) - ((header?.y ?? 0) + (header?.height ?? 0));
      expect(gap).toBeGreaterThanOrEqual(-1);
      expect(gap).toBeLessThanOrEqual(24);
    }
    await toggle.click();
    const toc = page.getByTestId('toc');
    await expect(toc.locator('[aria-current="location"]')).toHaveAttribute('href', /#overview$/);
    await toc.locator('a[href$="#weighted-sum"]').click();
    const heading = page.locator('h2[id="weighted-sum"]');
    await expect(heading).toBeInViewport();
    // The sticky toggle must not cover the heading it has just jumped to.
    const bar = await toggle.boundingBox();
    expect((await heading.boundingBox())?.y).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0) - 1);
  });
}

test('AC-02 @desktop sidebar navigation moves between lessons', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await expectSidebarNavigation(page, TRANSFORMER);
});

test('AC-02 @mobile sidebar navigation opens from its toggle and moves between lessons', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const sidebar = page.getByTestId('nav-sidebar');
  await expect(page.getByTestId('nav-toggle')).toBeVisible();
  await expect(sidebar).toBeHidden();
  await page.getByTestId('nav-toggle').click();
  await expect(sidebar).toBeVisible();
  await expectSidebarNavigation(page, TRANSFORMER);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('AC-02 the lesson and its diagram stay readable', async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, 'th'));
    await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title.th);
    await expect(page.locator('.katex-display').first()).toBeVisible();
    const image = page.getByTestId('viz-attention-flow').locator('img');
    await expect(image).toHaveAttribute('alt', /\S/);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  });

  test('AC-02 the root URL forwards to the Thai home page', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/th\/$/);
  });
});

async function expectFullLesson(page: Page, locale: Locale): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title[locale]);
  await expect(page.locator('.katex-display').first()).toBeVisible();
  await expect(page.locator('.katex:not(.katex-display .katex)').first()).toBeVisible();
  await expect(page.locator('.katex-error')).toHaveCount(0);
  // Proves the bundled KaTeX stylesheet applied; without it every formula shows twice.
  await expect(page.locator('.katex-mathml').first()).toHaveCSS('position', 'absolute');
  await expect(page.locator('pre code').first()).toBeVisible();
  await expect(page.locator('table').first()).toBeVisible();
  await expect(page.getByTestId('viz-attention-flow')).toBeAttached();
  await expect(page.getByTestId('viz-weighted-sum')).toBeAttached();
  await expect(page.locator('h2[id="limits"]')).toBeInViewport();
}

async function expectSidebarNavigation(page: Page, target: FixtureLesson): Promise<void> {
  const link = page.getByTestId('nav-sidebar').locator(`[data-testid="lesson-link"][data-lesson-id="${target.id}"]`);
  await linkIn(link).click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(target, 'en')}$`));
  await expect(page.getByTestId('lesson-title')).toHaveText(target.title.en);
}
