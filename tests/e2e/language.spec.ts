import type { Page } from '@playwright/test';
import { LOCALES } from '../../src/contracts/core.ts';
import {
  ATTENTION, CHAT_OPEN_LABEL, DOT_PRODUCT, THAI, lessonPath, other, pageTypes,
} from './fixtures.ts';
import { expect, mountViz, openPageType, openSettledAttention, scrollPast, test } from './support.ts';

const storedLocale = (page: Page): Promise<string | null> =>
  page.evaluate(() => localStorage.getItem('ml-atlas:locale'));

test('AC-14 switching a lesson to English and back translates content, contents and controls', async ({
  page, browser, baseURL, health,
}) => {
  await page.goto(lessonPath(ATTENTION, 'th'));
  await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title.th);
  await expect(page.getByTestId('toc')).toContainText(THAI);
  const thaiMarkRead = await page.getByTestId('mark-read').innerText();

  await page.getByTestId('lang-switch-en').click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'en')}$`));
  await expectEnglishLesson(page);
  expect(await page.getByTestId('mark-read').innerText()).not.toBe(thaiMarkRead);

  const fresh = await browser.newContext({ baseURL });
  health.watch(fresh);
  const direct = await fresh.newPage();
  await direct.goto(page.url());
  await expectEnglishLesson(direct);
  expect(await storedLocale(direct), 'a direct URL must not save a preference').toBeNull();
  await direct.getByTestId('lang-switch-th').click();
  await expect(direct.getByTestId('lesson-title')).toHaveText(ATTENTION.title.th);
  await expect(direct.locator('html')).toHaveAttribute('lang', 'th');
  await fresh.close();
});

test('AC-14 the switch uses the other language slug', async ({ page }) => {
  await page.goto(lessonPath(DOT_PRODUCT, 'th'));
  await page.getByTestId('lang-switch-en').click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(DOT_PRODUCT, 'en')}$`));
  await expect(page.getByTestId('lesson-title')).toHaveText(DOT_PRODUCT.title.en);
});

test('AC-14 the anchor in the direct URL is kept when switching', async ({ page }) => {
  await page.goto(`${lessonPath(ATTENTION, 'th')}#limits`);
  await page.getByTestId('lang-switch-en').click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'en')}#limits$`));
  await expect(page.locator('h2[id="limits"]')).toBeInViewport();
});

test('AC-14 an anchor chosen after loading is kept when switching', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await page.evaluate(() => { window.location.hash = 'weighted-sum'; });
  await page.getByTestId('lang-switch-th').click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'th')}#weighted-sum$`));
  await expect(page.locator('h2[id="weighted-sum"]')).toBeInViewport();
});

test('AC-14 switching keeps the section being read when the URL has no anchor', async ({ page }) => {
  await openSettledAttention(page, 'th');
  await scrollPast(page, 'weighted-sum');
  await page.getByTestId('lang-switch-en').click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'en')}#weighted-sum$`));
  await expect(page.locator('h2[id="weighted-sum"]')).toBeInViewport();
});

test('AC-14 switching follows the reading position, not an older anchor in the URL', async ({ page }) => {
  await openSettledAttention(page, 'th');
  await page.evaluate(() => { window.location.hash = 'overview'; });
  await scrollPast(page, 'weighted-sum');
  await page.getByTestId('lang-switch-en').click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'en')}#weighted-sum$`));
  await expect(page.locator('h2[id="weighted-sum"]')).toBeInViewport();
});

test('AC-14 switching above the first heading adds no anchor, even if the URL still has one', async ({ page }) => {
  await openSettledAttention(page, 'th');
  await page.evaluate(() => { window.location.hash = 'weighted-sum'; });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.getByTestId('lang-switch-en').click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, 'en')}$`));
});

for (const locale of LOCALES) {
  const next = other(locale);

  test(`AC-14 [${locale}] every page type offers both languages and keeps the place`, async ({ page, health }) => {
    for (const type of pageTypes(locale)) {
      await openPageType(page, health, type);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.getByTestId('lang-switch-th'), type.name).toBeVisible();
      await expect(page.getByTestId('lang-switch-en'), type.name).toBeVisible();
      await expect(page.getByTestId(`lang-switch-${locale}`)).toHaveAttribute('aria-current', 'true');
      await expect(page.getByTestId('chat-open')).toHaveAccessibleName(CHAT_OPEN_LABEL[locale]);
    }
  });

  test(`AC-14 [${locale}] switching keeps track and search query, and not-found goes home`, async ({ page, health }) => {
    await page.goto(`/${locale}/learn/llm/`);
    await page.getByTestId(`lang-switch-${next}`).click();
    await expect(page).toHaveURL(new RegExp(`/${next}/learn/llm/$`));

    await page.goto(`/${locale}/search/?q=ATTN#top`);
    await page.getByTestId(`lang-switch-${next}`).click();
    await expect(page).toHaveURL(new RegExp(`/${next}/search/\\?q=ATTN#top$`));
    await expect(page.getByTestId('search-result').first()).toContainText(ATTENTION.title[next]);

    health.allowError(/status of 404/);
    await page.goto(`/${locale}/lessons/no-such-lesson/`);
    await page.getByTestId(`lang-switch-${next}`).click();
    await expect(page).toHaveURL(new RegExp(`/${next}/$`));
  });

  test(`AC-14 [${locale}] the saved choice decides where the root URL goes`, async ({ page }) => {
    await page.goto(`/${next}/`);
    expect(await storedLocale(page)).toBeNull();
    await page.getByTestId(`lang-switch-${locale}`).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/$`));
    expect(await storedLocale(page)).toBe(locale);
    await page.goto('/');
    await expect(page).toHaveURL(new RegExp(`/${locale}/$`));
  });
}

for (const [name, stored] of [['nothing saved', null], ['a corrupt value', 'xx-<script>']] as const) {
  test(`AC-14 the root URL opens Thai with ${name}`, async ({ page }) => {
    await page.goto('/en/');
    await page.evaluate((value) => {
      localStorage.clear();
      if (value !== null) localStorage.setItem('ml-atlas:locale', value);
    }, stored);
    await page.goto('/');
    await expect(page).toHaveURL(/\/th\/$/);
  });
}

test.describe('static links', () => {
  test.use({ javaScriptEnabled: false });

  test('AC-14 the language switch is a plain link to the counterpart lesson', async ({ page }) => {
    await page.goto(lessonPath(DOT_PRODUCT, 'th'));
    await expect(page.getByTestId('lang-switch-en')).toHaveAttribute('href', lessonPath(DOT_PRODUCT, 'en'));
    await page.getByTestId('lang-switch-en').click();
    await expect(page.getByTestId('lesson-title')).toHaveText(DOT_PRODUCT.title.en);
  });
});

async function expectEnglishLesson(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title.en);
  await expect(page.getByTestId('lang-switch-en')).toHaveAttribute('aria-current', 'true');
  const diagram = await mountViz(page, 'attention-flow');
  const sim = await mountViz(page, 'weighted-sum');
  for (const region of [
    page.getByTestId('toc'),
    page.getByTestId('relations-prerequisite'),
    page.getByTestId('mark-read'),
    diagram,
    sim,
  ]) {
    await expect(region).toContainText(/[A-Za-z]/);
    await expect(region).not.toContainText(THAI);
  }
}
