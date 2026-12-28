import type { Page } from '@playwright/test';
import { LOCALES, type Locale } from '../../src/contracts/core.ts';
import { relationReason } from '../support/content.ts';
import { ATTENTION, DOT_PRODUCT, TRANSFORMER, lessonPath } from './fixtures.ts';
import { expect, linkIn, test } from './support.ts';

type Group = 'prerequisite' | 'unlocks' | 'related' | 'application';
const GROUPS: readonly Group[] = ['prerequisite', 'unlocks', 'related', 'application'];

interface Entry {
  readonly target: string;
  /** Relation whose reason must be shown, as [from, type, to] in the source files. */
  readonly reason: readonly [string, string, string];
}

const EXPECTED = [
  {
    lesson: ATTENTION,
    groups: {
      prerequisite: [{ target: 'dot-product', reason: ['attention', 'prerequisite', 'dot-product'] }],
      unlocks: [{ target: 'transformer', reason: ['transformer', 'prerequisite', 'attention'] }],
      application: [{ target: 'transformer', reason: ['attention', 'application', 'transformer'] }],
    },
  },
  {
    lesson: DOT_PRODUCT,
    groups: {
      unlocks: [{ target: 'attention', reason: ['attention', 'prerequisite', 'dot-product'] }],
      related: [{ target: 'transformer', reason: ['transformer', 'related', 'dot-product'] }],
    },
  },
  {
    lesson: TRANSFORMER,
    groups: {
      prerequisite: [{ target: 'attention', reason: ['transformer', 'prerequisite', 'attention'] }],
      related: [{ target: 'dot-product', reason: ['transformer', 'related', 'dot-product'] }],
    },
  },
] as const satisfies readonly { lesson: unknown; groups: Partial<Record<Group, readonly Entry[]>> }[];

for (const locale of LOCALES) {
  test(`AC-04 [${locale}] the end of a lesson offers the next one in its track`, async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, locale));
    const next = page.getByTestId('next-lesson');
    await expect(next).toContainText(TRANSFORMER.title[locale]);
    await expect(page.getByTestId('track-end')).toHaveCount(0);
    await linkIn(next).click();
    await expect(page).toHaveURL(new RegExp(`${lessonPath(TRANSFORMER, locale)}$`));
    await expect(page.getByTestId('lesson-title')).toHaveText(TRANSFORMER.title[locale]);
  });

  test(`AC-04 [${locale}] the last lesson of a track says so and links home`, async ({ page }) => {
    for (const lesson of [TRANSFORMER, DOT_PRODUCT]) {
      await page.goto(lessonPath(lesson, locale));
      const end = page.getByTestId('track-end');
      await expect(end, lesson.id).toContainText(/\S/);
      await expect(page.getByTestId('next-lesson'), lesson.id).toHaveCount(0);
      await expect(linkIn(end)).toHaveAttribute('href', `/${locale}/`);
    }
  });

  for (const { lesson, groups } of EXPECTED) {
    test(`AC-04 [${locale}] ${lesson.id} shows exactly its relation groups with localized reasons`, async ({ page }) => {
      await page.goto(lessonPath(lesson, locale));
      await expect(page.getByTestId('lesson-title')).toHaveText(lesson.title[locale]);
      const wanted: Partial<Record<Group, readonly Entry[]>> = groups;
      for (const group of GROUPS) await expectGroup(page, group, wanted[group] ?? [], locale);
    });
  }

  test(`AC-04 [${locale}] foundation and follow-up links navigate both ways`, async ({ page }) => {
    await page.goto(lessonPath(ATTENTION, locale));
    await clickRelation(page, 'prerequisite', 'dot-product');
    await expect(page).toHaveURL(new RegExp(`${lessonPath(DOT_PRODUCT, locale)}$`));
    await clickRelation(page, 'unlocks', 'attention');
    await expect(page).toHaveURL(new RegExp(`${lessonPath(ATTENTION, locale)}$`));
    await clickRelation(page, 'application', 'transformer');
    await expect(page.getByTestId('lesson-title')).toHaveText(TRANSFORMER.title[locale]);
  });
}

async function expectGroup(page: Page, group: Group, entries: readonly Entry[], locale: Locale): Promise<void> {
  const container = page.getByTestId(`relations-${group}`);
  if (entries.length === 0) {
    await expect(container, `${group} must not render when empty`).toHaveCount(0);
    return;
  }
  const links = container.getByTestId('relation-link');
  await expect(links).toHaveCount(entries.length);
  for (const { target, reason: [from, type, to] } of entries) {
    await expect(container.locator(`[data-testid="relation-link"][data-lesson-id="${target}"]`)).toBeVisible();
    await expect(container).toContainText(relationReason(from, type, to, locale));
  }
}

async function clickRelation(page: Page, group: Group, target: string): Promise<void> {
  const link = page.getByTestId(`relations-${group}`).locator(`[data-testid="relation-link"][data-lesson-id="${target}"]`);
  await linkIn(link).click();
}
