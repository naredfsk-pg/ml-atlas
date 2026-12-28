import { expect, test as base, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { APP_ORIGINS } from './env.ts';
import type { PageType } from './fixtures.ts';

export interface Health {
  /** Declare a console error that the test provokes on purpose. Matched against "<text> @ <url>". */
  allowError(pattern: RegExp): void;
  /** Attach the same checks to a context the test created itself. */
  watch(context: BrowserContext): void;
}

/** Every UI test fails on a console error, an uncaught exception, or a request leaving the app. */
export const test = base.extend<{ health: Health }>({
  health: [
    async ({ context }, use) => {
      const errors: string[] = [];
      const external: string[] = [];
      const allowed: RegExp[] = [];
      const health: Health = {
        allowError: (pattern) => void allowed.push(pattern),
        watch: (target) => {
          target.on('console', (message) => {
            if (message.type() === 'error') errors.push(`${message.text()} @ ${message.location().url}`);
          });
          target.on('weberror', (webError) => errors.push(`uncaught: ${webError.error().message}`));
          target.on('request', (request) => {
            const url = new URL(request.url());
            if (!/^(https?|wss?):$/.test(url.protocol)) return;
            if (!APP_ORIGINS.includes(url.origin)) external.push(request.url());
          });
        },
      };
      health.watch(context);
      await use(health);
      expect(external, 'requests to external origins').toEqual([]);
      expect(errors.filter((error) => !allowed.some((pattern) => pattern.test(error))), 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const NOT_FOUND_ERROR = /status of 404/;

export async function openPageType(page: Page, health: Health, type: PageType): Promise<void> {
  if (type.status === 404) health.allowError(NOT_FOUND_ERROR);
  const response = await page.goto(type.path);
  expect(response?.status(), type.path).toBe(type.status);
  await expect(page.getByTestId(type.ready).filter({ visible: true }).first()).toBeVisible();
  if (type.name !== 'lesson with visualizations') return;
  await mountViz(page, 'attention-flow');
  await mountViz(page, 'weighted-sum');
}

export async function mountViz(page: Page, id: string): Promise<Locator> {
  const viz = page.getByTestId(`viz-${id}`);
  await viz.scrollIntoViewIfNeeded();
  await expect(viz).toHaveAttribute('data-viz-state', 'ready');
  return viz;
}

/** Scrolls until the heading is `past` px above the top of the window, so the reader is inside that section. */
export async function scrollPast(page: Page, anchor: string, past = 150): Promise<void> {
  await page.evaluate(([id, offset]) => {
    const heading = document.getElementById(id);
    if (!heading) throw new Error(`no heading ${id}`);
    window.scrollTo({ top: heading.getBoundingClientRect().top + window.scrollY + offset, behavior: 'instant' });
  }, [anchor, past] as const);
}

/** Opens a lesson and mounts both widgets first, so later scroll positions do not move under the test. */
export async function openSettledAttention(page: Page, locale: 'th' | 'en' = 'en'): Promise<void> {
  await page.goto(`/${locale}/lessons/attention/`);
  await mountViz(page, 'attention-flow');
  await mountViz(page, 'weighted-sum');
}

export const headingText = async (page: Page, anchor: string): Promise<string> =>
  (await page.locator(`h2[id="${anchor}"]`).innerText()).replace(/#/g, '').trim();

/** The testid element itself when it is a link, otherwise the first link inside it. */
export const linkIn = (scope: Locator): Locator => scope.locator('xpath=descendant-or-self::a[@href]').first();

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const width = page.viewportSize()?.width;
  if (!width) throw new Error('viewport size required');
  await expect
    .poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)), {
      message: `page is wider than ${width}px`,
    })
    .toBeLessThanOrEqual(width);
}

/** In the window and on top at its centre, as it stands: nothing is scrolled to reach it. */
export async function expectClickable(target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  await expect
    .poll(
      () => target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      }),
      { message: 'control is inside the window and not covered' },
    )
    .toBe(true);
}

export async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 150; presses += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('element is not reachable with the Tab key');
}
