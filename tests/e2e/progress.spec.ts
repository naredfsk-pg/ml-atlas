import type { Page } from '@playwright/test';
import { LOCALES } from '../../src/contracts/core.ts';
import { ATTENTION, DOT_PRODUCT, TRANSFORMER, lessonPath, type FixtureLesson } from './fixtures.ts';
import { expect, headingText, linkIn, mountViz, openSettledAttention, scrollPast, test } from './support.ts';

const PROGRESS_KEY = 'ml-atlas:progress';

test('AC-10 read mark and last lesson survive refresh, a new tab and a browser restart', async ({
  page, context, browser, baseURL, health,
}) => {
  await page.goto(lessonPath(ATTENTION, 'th'));
  const mark = page.getByTestId('mark-read');
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  expect(await readProgress(page)).toEqual(savedAfterFinishingAttention());

  await page.reload();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');

  const tab = await context.newPage();
  await page.close();
  // Attention is finished and transformer follows it unread, so that is what is offered (section 10).
  await tab.goto('/th/');
  await expectContinueReading(tab, TRANSFORMER, 'th');

  const restarted = await browser.newContext({ baseURL, storageState: await context.storageState() });
  health.watch(restarted);
  const again = await restarted.newPage();
  await again.goto('/th/');
  await expectContinueReading(again, TRANSFORMER, 'th');
  await again.goto(lessonPath(ATTENTION, 'th'));
  await expect(again.getByTestId('mark-read')).toHaveAttribute('aria-pressed', 'true');
  await restarted.close();
});

test('AC-10 the read mark toggles off again and stays off', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const mark = page.getByTestId('mark-read');
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
});

test('AC-10 continue reading is absent on a fresh profile and follows the latest lesson', async ({ page }) => {
  await page.goto('/en/');
  await expect(page.getByTestId('track-link').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId('continue-reading')).toHaveCount(0);

  for (const lesson of [ATTENTION, TRANSFORMER]) {
    await page.goto(lessonPath(lesson, 'en'));
    await expect(page.getByTestId('mark-read')).toBeVisible();
    await page.goto('/en/');
    await expectContinueReading(page, lesson, 'en');
  }
});

test('AC-15 Thai search on the English site, then last read follows the lesson across languages', async ({ page }) => {
  for (const [query, lesson] of [['สนใจ', ATTENTION], ['ผลคูณ', DOT_PRODUCT]] as const) {
    await page.goto(`/en/search/?q=${encodeURIComponent(query)}`);
    const result = page.locator(`[data-testid="search-result"][data-lesson-id="${lesson.id}"]`);
    await linkIn(result).click();
    await expect(page).toHaveURL(new RegExp(`${lessonPath(lesson, 'en')}$`));
    await expect(page.getByTestId('lesson-title')).toHaveText(lesson.title.en);
    await page.goto('/en/');
    await expectContinueReading(page, lesson, 'en');
    await page.getByTestId('lang-switch-th').click();
    await expect(page).toHaveURL(/\/th\/$/);
    await expectContinueReading(page, lesson, 'th');
  }
});

test('AC-15 the read mark is shared between the two languages', async ({ page }) => {
  await page.goto(lessonPath(DOT_PRODUCT, 'th'));
  await page.getByTestId('mark-read').click();
  await expect(page.getByTestId('mark-read')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('lang-switch-en').click();
  // Pressing the button scrolls down the page, so the switch may carry the section reached (contract §2).
  await expect(page).toHaveURL(new RegExp(`${lessonPath(DOT_PRODUCT, 'en')}(#(definition|example))?$`));
  await expect(page.getByTestId('mark-read')).toHaveAttribute('aria-pressed', 'true');
});

const CORRUPT: readonly [string, string][] = [
  ['broken JSON', '{not json'],
  ['null', 'null'],
  ['array', '[]'],
  ['string', '"attention"'],
  ['unknown version', '{"version":99,"lastLessonId":"attention","readLessonIds":["attention"]}'],
  ['wrong field types', '{"version":1,"lastLessonId":5,"readLessonIds":"attention"}'],
  ['wrong recent shape', '{"version":1,"lastLessonId":"attention","readLessonIds":["attention"],"recent":"attention"}'],
];
for (const [name, stored] of CORRUPT) {
  test(`AC-10 corrupt saved progress (${name}) is ignored and overwritten`, async ({ page }) => {
    await page.goto('/en/');
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [PROGRESS_KEY, stored] as const);
    await page.reload();
    await expect(page.getByTestId('track-link').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByTestId('continue-reading')).toHaveCount(0);

    await page.goto(lessonPath(ATTENTION, 'en'));
    const mark = page.getByTestId('mark-read');
    await expect(mark).toHaveAttribute('aria-pressed', 'false');
    await mark.click();
    await expect(mark).toHaveAttribute('aria-pressed', 'true');
    expect(await readProgress(page)).toEqual(savedAfterFinishingAttention());
  });
}

test('AC-10 a saved lesson id that no longer exists is not shown', async ({ page }) => {
  await page.goto('/en/');
  await page.evaluate((key) => {
    localStorage.setItem(key, '{"version":1,"lastLessonId":"ghost","readLessonIds":["ghost"]}');
  }, PROGRESS_KEY);
  await page.reload();
  await expect(page.getByTestId('track-link').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId('continue-reading')).toHaveCount(0);
});

for (const locale of LOCALES) {
  test(`AC-10 [${locale}] continue reading returns to the section and names it`, async ({ page }) => {
    await openSettledAttention(page, locale);
    const section = await headingText(page, 'weighted-sum');
    await scrollPast(page, 'weighted-sum');
    await expect.poll(() => readProgress(page)).toMatchObject({
      recent: [{ lessonId: 'attention', anchor: 'weighted-sum' }],
    });

    await page.goto(`/${locale}/`);
    await expectContinueReading(page, ATTENTION, locale, 'weighted-sum');
    const resume = page.getByTestId('continue-reading');
    await expect(resume).toContainText(ATTENTION.title[locale]);
    await expect(resume).toContainText(section);
    await linkIn(resume).click();
    await expect(page.locator('h2[id="weighted-sum"]')).toBeInViewport();
  });
}

test('AC-10 the other recent lessons are listed below, newest first and without repeats', async ({ page }) => {
  for (const lesson of [DOT_PRODUCT, TRANSFORMER, ATTENTION]) await page.goto(lessonPath(lesson, 'en'));
  await page.goto('/en/');
  await expectContinueReading(page, ATTENTION, 'en');
  await expectRecentLessons(page, [TRANSFORMER, DOT_PRODUCT]);

  await page.goto(lessonPath(DOT_PRODUCT, 'en'));
  await page.goto('/en/');
  await expectContinueReading(page, DOT_PRODUCT, 'en');
  await expectRecentLessons(page, [ATTENTION, TRANSFORMER]);
});

test('AC-10 the recent list holds three lessons at most', async ({ page }) => {
  await page.goto('/en/');
  await page.evaluate((key) => {
    const recent = ['ghost-a', 'ghost-b', 'ghost-c'].map((lessonId) => ({ lessonId, anchor: null }));
    localStorage.setItem(key, JSON.stringify({ version: 1, lastLessonId: 'ghost-a', readLessonIds: [], recent }));
  }, PROGRESS_KEY);
  await page.goto(lessonPath(ATTENTION, 'en'));
  await expect.poll(() => readProgress(page)).toMatchObject({
    lastLessonId: 'attention',
    recent: [{ lessonId: 'attention' }, { lessonId: 'ghost-a' }, { lessonId: 'ghost-b' }],
  });
  expect((await readProgress(page) as { recent: unknown[] }).recent).toHaveLength(3);
});

test('AC-10 after finishing a lesson the next unread one is offered', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await page.getByTestId('mark-read').click();
  await page.goto('/en/');
  await expectContinueReading(page, TRANSFORMER, 'en');
  await expect(page.getByTestId('continue-reading')).toContainText(TRANSFORMER.title.en);
});

test('AC-10 with the whole track finished nothing is offered to continue', async ({ page }) => {
  for (const lesson of [TRANSFORMER, ATTENTION]) {
    await page.goto(lessonPath(lesson, 'en'));
    await page.getByTestId('mark-read').click();
  }
  await page.goto('/en/');
  await expectRecentLessons(page, [ATTENTION, TRANSFORMER]);
  await expect(page.getByTestId('continue-reading')).toHaveCount(0);
});

const RECENT_TITLE = { th: 'เปิดล่าสุด', en: 'Recently opened' } as const;

for (const locale of LOCALES) {
  test(`AC-10 [${locale}] a finished last lesson of a track moves to the recently opened list`, async ({ page }) => {
    await page.goto(lessonPath(TRANSFORMER, locale));
    await page.getByTestId('mark-read').click();
    await page.goto(`/${locale}/`);
    await expect(page.getByText(RECENT_TITLE[locale], { exact: true })).toBeVisible();
    await expect(linkIn(page.getByTestId('recent-lesson'))).toHaveAttribute(
      'href', new RegExp(`^${lessonPath(TRANSFORMER, locale)}(#[a-z0-9-]+)?$`),
    );
    await expect(page.getByTestId('continue-reading')).toHaveCount(0);
  });
}

test('AC-10 coming back to a lesson tab makes it the one to continue again', async ({ page, context }) => {
  await openSettledAttention(page);
  await scrollPast(page, 'weighted-sum');
  const lookup = await context.newPage();
  await lookup.goto(lessonPath(DOT_PRODUCT, 'en'));
  await expect.poll(() => readProgress(page)).toMatchObject({ lastLessonId: 'dot-product' });
  await lookup.close();

  await page.bringToFront();
  // Headless tabs never hide, so the event a real return raises is sent by hand.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => readProgress(page)).toMatchObject({
    lastLessonId: 'attention',
    recent: [{ lessonId: 'attention', anchor: 'weighted-sum' }, { lessonId: 'dot-product' }],
  });
  const home = await context.newPage();
  await home.goto('/en/');
  await expectContinueReading(home, ATTENTION, 'en', 'weighted-sum');
});

const WITHOUT_RECENT = '{"version":1,"lastLessonId":"attention","readLessonIds":["dot-product"]}';

test('AC-10 progress saved before `recent` existed is still accepted', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
  });
  await page.goto('/en/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [PROGRESS_KEY, WITHOUT_RECENT] as const);
  await page.reload();
  await expectContinueReading(page, ATTENTION, 'en');
  await page.goto(lessonPath(DOT_PRODUCT, 'en'));
  await expect(page.getByTestId('mark-read')).toHaveAttribute('aria-pressed', 'true');
  expect(warnings).toEqual([]);
});

test('AC-10 old progress gains `recent` without losing what it held', async ({ page }) => {
  await page.goto('/en/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [PROGRESS_KEY, WITHOUT_RECENT] as const);
  await page.goto(lessonPath(TRANSFORMER, 'en'));
  await expect.poll(() => readProgress(page)).toMatchObject({
    version: 1, lastLessonId: 'transformer', readLessonIds: ['dot-product'], recent: [{ lessonId: 'transformer' }],
  });
});

test('AC-10 marking a lesson in one tab updates the other tab', async ({ page, context }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const second = await context.newPage();
  await second.goto(lessonPath(ATTENTION, 'en'));
  const [here, there] = [page.getByTestId('mark-read'), second.getByTestId('mark-read')];

  await here.click();
  await expect(here).toHaveAttribute('aria-pressed', 'true');
  await expect(there).toHaveAttribute('aria-pressed', 'true');
  await there.click();
  await expect(there).toHaveAttribute('aria-pressed', 'false');
  await expect(here).toHaveAttribute('aria-pressed', 'false');
  expect(await readProgress(page)).toMatchObject({ readLessonIds: [] });
});

test('AC-10 the button does what it shows, even when storage changed underneath', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const mark = page.getByTestId('mark-read');
  await expect(mark).toHaveAttribute('aria-pressed', 'false');
  // A write from the same document raises no `storage` event, so the button is now out of date.
  await page.evaluate((key) => {
    localStorage.setItem(key, '{"version":1,"lastLessonId":"attention","readLessonIds":["attention"]}');
  }, PROGRESS_KEY);
  await mark.click();
  await expect(mark).toHaveAttribute('aria-pressed', 'true');
  expect(await readProgress(page)).toMatchObject({ readLessonIds: ['attention'] });
});

test('AC-10 two tabs marking different lessons keep both marks', async ({ page, context }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  const second = await context.newPage();
  await second.goto(lessonPath(DOT_PRODUCT, 'en'));
  await page.getByTestId('mark-read').click();
  await second.getByTestId('mark-read').click();
  const saved = await readProgress(page) as { readLessonIds: string[] };
  expect([...saved.readLessonIds].sort()).toEqual(['attention', 'dot-product']);
});

for (const locale of LOCALES) {
  test(`AC-10 [${locale}] with storage blocked the site reads normally and warns`, async ({ page, context }) => {
    await context.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('blocked', 'SecurityError'); },
      });
    });
    await page.goto('/');
    await expect(page).toHaveURL(/\/th\/$/);
    await expect(page.getByTestId('track-link').filter({ visible: true }).first()).toBeVisible();

    await page.goto(lessonPath(ATTENTION, locale));
    await expect(page.getByTestId('lesson-title')).toHaveText(ATTENTION.title[locale]);
    await expect(page.getByTestId('storage-warning')).toBeVisible();
    const mark = page.getByTestId('mark-read');
    await mark.click();
    await expect(mark).toHaveAttribute('aria-pressed', 'true');
    const sim = await mountViz(page, 'weighted-sum');
    await sim.getByTestId('sim-next').click();
    await expect(sim.getByTestId('sim-step-index')).toHaveText('2 / 3');
    const next = locale === 'th' ? 'en' : 'th';
    await page.getByTestId(`lang-switch-${next}`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', next);
  });
}

test('AC-10 a failing write (quota) shows the warning and keeps state in memory', async ({ page, context }) => {
  await context.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await page.goto(lessonPath(ATTENTION, 'en'));
  await expect(page.getByTestId('storage-warning')).toBeVisible();
  await page.getByTestId('mark-read').click();
  await expect(page.getByTestId('mark-read')).toHaveAttribute('aria-pressed', 'true');
});

test('AC-10 no storage warning when saving works', async ({ page }) => {
  await page.goto(lessonPath(ATTENTION, 'en'));
  await page.getByTestId('mark-read').click();
  await expect(page.getByTestId('mark-read')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('storage-warning')).toBeHidden();
});

async function readProgress(page: Page): Promise<unknown> {
  return page.evaluate((key): unknown => JSON.parse(localStorage.getItem(key) ?? 'null'), PROGRESS_KEY);
}

async function expectContinueReading(
  page: Page, lesson: FixtureLesson, locale: 'th' | 'en', anchor?: string,
): Promise<void> {
  const href = `${lessonPath(lesson, locale)}${anchor ? `#${anchor}` : ''}`;
  await expect(linkIn(page.getByTestId('continue-reading'))).toHaveAttribute('href', href);
}

/** The exact stored shape. The mark button sits below the last sections, so the anchor is one of those two. */
function savedAfterFinishingAttention(): unknown {
  return {
    version: 1,
    lastLessonId: 'attention',
    readLessonIds: ['attention'],
    recent: [{ lessonId: 'attention', anchor: expect.stringMatching(/^(weighted-sum|limits)$/) }],
  };
}

async function expectRecentLessons(page: Page, lessons: readonly FixtureLesson[]): Promise<void> {
  const recent = page.getByTestId('recent-lesson');
  await expect(recent).toHaveCount(lessons.length);
  for (const [index, lesson] of lessons.entries()) {
    await expect(linkIn(recent.nth(index))).toHaveAttribute(
      'href', new RegExp(`^${lessonPath(lesson, 'en')}(#[a-z0-9-]+)?$`),
    );
  }
}
