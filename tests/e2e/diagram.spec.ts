import type { Locator, Page } from '@playwright/test';
import { LOCALES } from '../../src/contracts/core.ts';
import { ATTENTION, lessonPath } from './fixtures.ts';
import { expect, expectNoHorizontalOverflow, mountViz, tabTo, test } from './support.ts';

interface Diagram {
  readonly viz: Locator;
  readonly viewport: Locator;
  readonly button: (name: 'zoom-in' | 'zoom-out' | 'reset' | 'expand') => Locator;
}

test('AC-06 buttons zoom in quarter steps between 1 and 4 and reset the view', async ({ page }) => {
  const { viewport, button } = await openDiagram(page);
  await expectZoom(viewport, 1);
  const fitted = await readPan(viewport);

  await button('zoom-in').click();
  await expectZoom(viewport, 1.25);
  await button('zoom-out').click();
  await expectZoom(viewport, 1);

  for (let step = 0; step < 12; step += 1) await button('zoom-in').click();
  await expectZoom(viewport, 4);
  await viewport.press('+');
  await expectZoom(viewport, 4);
  await expectNoHorizontalOverflow(page);

  await button('reset').click();
  await expectZoom(viewport, 1);
  await expect.poll(() => readPan(viewport)).toEqual(fitted);
  await viewport.press('-');
  await expectZoom(viewport, 1);
});

test('AC-06 keyboard alone reaches the diagram, zooms, pans and resets', async ({ page }) => {
  const { viewport } = await openDiagram(page);
  const fitted = await readPan(viewport);
  await tabTo(page, viewport);

  for (let step = 0; step < 4; step += 1) await page.keyboard.press('+');
  await expectZoom(viewport, 2);
  await page.keyboard.press('-');
  await expectZoom(viewport, 1.75);

  for (const [forward, back, axis] of [['ArrowRight', 'ArrowLeft', 'x'], ['ArrowDown', 'ArrowUp', 'y']] as const) {
    const start = await readPan(viewport);
    await page.keyboard.press(forward);
    await expect.poll(async () => (await readPan(viewport))[axis], { message: forward }).not.toBe(start[axis]);
    await page.keyboard.press(back);
    await expect.poll(async () => (await readPan(viewport))[axis], { message: back }).toBeCloseTo(start[axis], 0);
  }

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('0');
  await expectZoom(viewport, 1);
  await expect.poll(() => readPan(viewport)).toEqual(fitted);
  await expect(viewport).toBeFocused();
});

test('AC-06 dragging pans a zoomed diagram', async ({ page }) => {
  const { viewport, button } = await openDiagram(page);
  for (let step = 0; step < 4; step += 1) await button('zoom-in').click();
  await expectZoom(viewport, 2);
  const before = await readPan(viewport);
  await viewport.scrollIntoViewIfNeeded();
  const box = await viewport.boundingBox();
  if (!box) throw new Error('diagram viewport has no box');
  await page.mouse.move(box.x + 12, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 72, box.y + 52, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => readPan(viewport)).not.toEqual(before);
});

test('AC-06 a plain wheel over the diagram scrolls the page instead of zooming', async ({ page }) => {
  const { viewport } = await openDiagram(page);
  await viewport.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await viewport.hover();
  const { scrollY, roomBelow } = await page.evaluate(() => ({
    scrollY: window.scrollY,
    roomBelow: document.documentElement.scrollHeight - window.innerHeight - window.scrollY,
  }));
  const direction = roomBelow > 100 ? 1 : -1;
  await page.mouse.wheel(0, 100 * direction);
  await expect.poll(async () => ((await page.evaluate(() => window.scrollY)) - scrollY) * direction).toBeGreaterThan(0);
  await expectZoom(viewport, 1);
});

test('AC-06 Ctrl with the wheel zooms the diagram', async ({ page }) => {
  const { viewport } = await openDiagram(page);
  await viewport.hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await expect.poll(async () => Number(await viewport.getAttribute('data-zoom'))).toBeGreaterThan(1);
});

for (const closing of ['close button', 'Escape'] as const) {
  test(`AC-06 the expanded dialog works and ${closing} returns focus to the expand button`, async ({ page }) => {
    const { button } = await openDiagram(page);
    const expand = button('expand');
    await tabTo(page, expand);
    await page.keyboard.press('Enter');

    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((element) => element.matches(':modal'))).toBe(true);
    const expanded = dialog.getByTestId('diagram-viewport');
    // Narrow screens open zoomed in far enough to read the labels (section 6).
    if ((page.viewportSize()?.width ?? 0) < 768) {
      await expect.poll(async () => Number(await expanded.getAttribute('data-zoom'))).toBeGreaterThan(1);
      const opened = Number(await expanded.getAttribute('data-zoom'));
      await dialog.getByTestId('diagram-zoom-out').click();
      await expectZoom(expanded, opened - 0.25);
      await dialog.getByTestId('diagram-reset').click();
    }
    await expectZoom(expanded, 1);
    await dialog.getByTestId('diagram-zoom-in').click();
    await expectZoom(expanded, 1.25);
    await dialog.getByTestId('diagram-reset').click();
    await expectZoom(expanded, 1);
    await dialog.locator('[data-testid="diagram-hotspot"][data-hotspot-id="key"]').click();
    await expect(dialog.getByTestId('diagram-detail')).toContainText('Key');

    if (closing === 'Escape') await page.keyboard.press('Escape');
    if (closing === 'close button') await dialog.getByTestId('diagram-close').click();
    await expect(dialog).toHaveCount(0);
    await expect(expand).toBeFocused();
  });
}

for (const locale of LOCALES) {
  test(`AC-06 [${locale}] every box of the diagram is a hotspot with its own detail`, async ({ page }) => {
    const { viz } = await openDiagram(page, locale);
    const detail = viz.getByTestId('diagram-detail').filter({ visible: true });
    const hotspots = viz.getByTestId('diagram-hotspot').filter({ visible: true });
    await expect(hotspots).toHaveCount(7);
    const seen = new Set<string>();
    for (const id of ['query', 'key', 'value', 'score', 'softmax', 'sum', 'output']) {
      const hotspot = viz.locator(`[data-testid="diagram-hotspot"][data-hotspot-id="${id}"]`).filter({ visible: true });
      await expect(hotspot, id).toHaveAccessibleName(/\S/);
      await hotspot.click();
      await expect(detail, id).toContainText((await hotspot.getAttribute('aria-label')) ?? id);
      seen.add(await detail.innerText());
    }
    expect(seen.size).toBe(7);
  });

  test(`AC-06 [${locale}] hotspots show their detail by pointer and by keyboard`, async ({ page }) => {
    const { viz } = await openDiagram(page, locale);
    const detail = viz.getByTestId('diagram-detail').filter({ visible: true });
    const seen = new Set<string>();
    for (const [id, label] of [['query', 'Query'], ['key', 'Key'], ['value', 'Value']] as const) {
      const hotspot = viz.locator(`[data-testid="diagram-hotspot"][data-hotspot-id="${id}"]`).filter({ visible: true });
      await expect(hotspot).toHaveAccessibleName(new RegExp(label));
      await hotspot.click();
      await expect(detail).toContainText(label);
      seen.add(await detail.innerText());
    }
    expect(seen.size).toBe(3);

    const query = viz.locator('[data-testid="diagram-hotspot"][data-hotspot-id="query"]').filter({ visible: true });
    for (const key of ['Enter', 'Space']) {
      await viz.locator('[data-testid="diagram-hotspot"][data-hotspot-id="value"]').filter({ visible: true }).click();
      await expect(detail).toContainText('Value');
      await query.focus();
      await page.keyboard.press(key);
      await expect(detail).toContainText('Query');
    }
    await tabTo(page, query);
  });
}

test('AC-06 @mobile pinching inside the diagram zooms the diagram and not the page', async ({ page }) => {
  const { viewport } = await openDiagram(page);
  await viewport.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const box = await viewport.boundingBox();
  if (!box) throw new Error('diagram viewport has no box');
  const session = await page.context().newCDPSession(page);
  await session.send('Input.synthesizePinchGesture', {
    x: box.x + box.width / 2, y: box.y + box.height / 2, scaleFactor: 2, gestureSourceType: 'touch',
  });
  await expect.poll(async () => Number(await viewport.getAttribute('data-zoom'))).toBeGreaterThan(1);
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
});

test('AC-06 @mobile the expanded diagram opens with labels of at least 14px', async ({ page }) => {
  const { button } = await openDiagram(page);
  const svg = await (await page.request.get('/diagrams/attention-flow.svg')).text();
  const frameWidth = Number(svg.match(/viewBox="0 0 ([\d.]+)/)?.[1]);
  const smallestFont = Math.min(...[...svg.matchAll(/font-size="([\d.]+)/g)].map((match) => Number(match[1])));
  expect(frameWidth * smallestFont, 'the SVG declares its frame and font sizes').toBeGreaterThan(0);

  await button('expand').click();
  const dialog = page.locator('dialog[open]');
  const image = dialog.locator('img');
  await expect
    .poll(async () => (((await image.boundingBox())?.width ?? 0) / frameWidth) * smallestFont)
    .toBeGreaterThanOrEqual(14);
  await dialog.getByTestId('diagram-reset').click();
  await expectZoom(dialog.getByTestId('diagram-viewport'), 1);
});

async function openDiagram(page: Page, locale: 'th' | 'en' = 'en'): Promise<Diagram> {
  await page.goto(lessonPath(ATTENTION, locale));
  const viz = await mountViz(page, 'attention-flow');
  // A closed dialog may hold a second, hidden copy of the controls.
  const visible = (testid: string): Locator => viz.getByTestId(testid).filter({ visible: true });
  const viewport = visible('diagram-viewport');
  await expect(viewport).toBeVisible();
  return { viz, viewport, button: (name) => visible(`diagram-${name}`) };
}

async function expectZoom(viewport: Locator, zoom: number): Promise<void> {
  await expect.poll(async () => Number(await viewport.getAttribute('data-zoom'))).toBe(zoom);
}

async function readPan(viewport: Locator): Promise<{ x: number; y: number }> {
  const raw = (await viewport.getAttribute('data-pan')) ?? '';
  const match = raw.match(/^(-?[\d.]+),\s*(-?[\d.]+)$/);
  if (!match) throw new Error(`data-pan is not "x,y": "${raw}"`);
  return { x: Number(match[1]), y: Number(match[2]) };
}
