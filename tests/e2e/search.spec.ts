import type { Page } from '@playwright/test';
import { LOCALES, type Locale } from '../../src/contracts/core.ts';
import { CHAT_URL } from './env.ts';
import { ATTENTION, CHAT_OPEN_LABEL, DOT_PRODUCT, lessonPath, type FixtureLesson } from './fixtures.ts';
import { expect, linkIn, test } from './support.ts';

for (const locale of LOCALES) {
  test(`AC-03 [${locale}] abbreviation typed on the home page finds the lesson first`, async ({ page }) => {
    await page.goto(`/${locale}/`);
    await page.getByTestId('home-search-input').fill('ATTN');
    await page.getByTestId('home-search-input').press('Enter');
    await expect(page).toHaveURL(new RegExp(`/${locale}/search/\\?q=ATTN$`));
    await expectFirstResult(page, ATTENTION, locale);
    await linkIn(page.getByTestId('search-result').first()).click();
    await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title[locale]);
  });

  test(`AC-03 [${locale}] Thai and English words match while typing`, async ({ page }) => {
    await page.goto(`/${locale}/search/`);
    const input = page.getByTestId('search-input');
    for (const [query, lesson] of [
      ['ผลคูณ', DOT_PRODUCT],
      ['ดอทโปรดักต์', DOT_PRODUCT],
      ['inner product', DOT_PRODUCT],
      ['สนใจ', ATTENTION],
      ['แอตเทนชัน', ATTENTION],
    ] as const) {
      await input.fill(query);
      await expectFirstResult(page, lesson, locale);
    }
  });

  test(`AC-03 [${locale}] a sub-heading match links to its anchor`, async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, locale));
    const heading = (await page.locator('h2[id="limits"]').innerText()).replace(/#/g, '').trim();
    expect(heading).not.toBe('');
    await page.goto(`/${locale}/search/`);
    await page.getByTestId('search-input').fill(heading);
    const result = page.locator('[data-testid="search-result"][data-lesson-id="attention"]');
    await expect(linkIn(result)).toHaveAttribute('href', `${lessonPath(ATTENTION, locale)}#limits`);
    await linkIn(result).click();
    await expect(page.locator('h2[id="limits"]')).toBeInViewport();
  });

  test(`AC-03 [${locale}] no match shows a clear empty state and a blank query shows nothing`, async ({ page }) => {
    await page.goto(`/${locale}/search/?q=zzqx`);
    const empty = page.getByTestId('search-empty');
    await expect(empty).toBeVisible();
    await expect(empty).toHaveText(/\S/);
    await expect(page.getByTestId('search-result')).toHaveCount(0);

    for (const blank of ['', '   ']) {
      await page.getByTestId('search-input').fill('ATTN');
      await expect(page.getByTestId('search-result').first()).toBeVisible();
      await page.getByTestId('search-input').fill(blank);
      await expect(page.getByTestId('search-result')).toHaveCount(0);
      await expect(empty).toBeHidden();
    }
  });
}

test('AC-03 query matching ignores case, width and surrounding spaces', async ({ page }) => {
  await page.goto('/en/search/');
  const empty = page.getByTestId('search-empty');
  for (const query of ['attn', '  ATTN  ', 'ＡＴＴＮ']) {
    // Pass through the empty state so results from the previous query cannot satisfy the next one.
    await page.getByTestId('search-input').fill('zzqx');
    await expect(empty).toBeVisible();
    await page.getByTestId('search-input').fill(query);
    await expectFirstResult(page, ATTENTION, 'en');
  }
});

test('AC-03 the draft lesson never appears in results', async ({ page }) => {
  await page.goto('/en/search/?q=LoRA');
  await expect(page.getByTestId('search-empty').or(page.getByTestId('search-result').first())).toBeVisible();
  await expect(page.locator('[data-testid="search-result"][data-lesson-id="lora"]')).toHaveCount(0);
});

test('AC-03 markup and very long queries are treated as plain text', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  const payload = '<img src="x-injected" onerror="alert(1)">';
  await page.goto(`/th/search/?q=${encodeURIComponent(payload)}`);
  await expect(page.getByTestId('search-input')).toHaveValue(payload);
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await expect(page.locator('img[src="x-injected"]')).toHaveCount(0);

  await page.getByTestId('search-input').fill('ก'.repeat(10_000));
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await page.getByTestId('search-input').fill('ATTN');
  await expectFirstResult(page, ATTENTION, 'th');
  expect(dialogs).toEqual([]);
});

test('AC-03 a result found through an alias says which one', async ({ page }) => {
  await page.goto('/th/search/?q=attn');
  const match = page.getByTestId('search-result').first().getByTestId('search-match');
  await expect(match).toContainText('ตรงกับ');
  await expect(match).toContainText('ATTN');

  await page.goto(`/en/search/?q=${encodeURIComponent('ดอทโปรดักต์')}`);
  await expect(page.getByTestId('search-match')).toContainText('ดอทโปรดักต์');

  await page.getByTestId('search-input').fill(ATTENTION.title.en);
  await expect(page.getByTestId('search-result').first()).toHaveAttribute('data-lesson-id', 'attention');
  await expect(page.getByTestId('search-match')).toHaveCount(0);
});

test('AC-03 the search page without a query focuses the search box', async ({ page }) => {
  await page.goto('/en/');
  await page.getByRole('banner').getByRole('link', { name: 'Search' }).click();
  await expect(page.getByTestId('search-input')).toBeFocused();
});

const SEARCHED_FIELDS: Record<Locale, readonly RegExp[]> = {
  th: [/ชื่อ/, /ตัวย่อ/, /หัวข้อ/, /คำอธิบายสั้น/],
  en: [/title|name/i, /abbreviation/i, /heading|section/i, /summar/i],
};

for (const locale of LOCALES) {
  test(`AC-03 [${locale}] the empty state says which fields are searched`, async ({ page }) => {
    await page.goto(`/${locale}/search/?q=softmax`);
    for (const field of SEARCHED_FIELDS[locale]) await expect(page.getByTestId('search-empty')).toHaveText(field);
  });

  test(`AC-03 [${locale}] the empty state offers no assistant while chat is off`, async ({ page }) => {
    await page.goto(`/${locale}/search/?q=softmax`);
    await expect(page.locator('html')).toHaveAttribute('data-chat', 'off');
    await expect(page.getByTestId('search-empty')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: CHAT_OPEN_LABEL[locale] })).toBeHidden();
  });
}

test.describe('with the assistant ready', () => {
  test.use({ baseURL: CHAT_URL });

  for (const locale of LOCALES) {
    test(`AC-03 [${locale}] the empty state offers to ask the assistant`, async ({ page }) => {
      await page.goto(`/${locale}/search/?q=softmax`);
      await expect(page.getByTestId('search-empty')).toBeVisible();
      const askAssistant = page.getByRole('main').getByRole('button', { name: CHAT_OPEN_LABEL[locale] });
      await expect(askAssistant).toBeVisible();
      await askAssistant.click();
      await expect(page.getByTestId('chat-panel')).toBeVisible();
    });
  }
});

async function expectFirstResult(page: Page, lesson: FixtureLesson, locale: Locale): Promise<void> {
  const first = page.getByTestId('search-result').first();
  await expect(first).toHaveAttribute('data-lesson-id', lesson.id);
  await expect(first).toContainText(lesson.title[locale]);
  await expect(linkIn(first)).toHaveAttribute('href', new RegExp(`^${lessonPath(lesson, locale)}(#[a-z0-9-]+)?$`));
}
