import type { Locator, Page } from '@playwright/test';
import { LOCALES, type Locale } from '../../src/contracts/core.ts';
import { ATTENTION, DEFAULT_INPUTS, STEP_NAMES, lessonPath } from './fixtures.ts';
import { expect, mountViz, test } from './support.ts';

const CLOCK_START = new Date('2026-01-01T00:00:00Z');
const CLOCK_PAUSE = new Date('2026-01-01T01:00:00Z');

for (const locale of LOCALES) {
  test(`AC-07 [${locale}] steps show the known values and stepping back repeats them exactly`, async ({ page }) => {
    const sim = await openSimulation(page, locale);
    await expectInputs(sim, DEFAULT_INPUTS);

    await expectStep(sim, locale, 0);
    await expectValues(sim, {});
    await expect(sim.getByTestId('sim-prev')).toBeDisabled();
    const seen = [await readValues(sim)];

    await sim.getByTestId('sim-next').click();
    await expectStep(sim, locale, 1);
    await expectValues(sim, { p1: '0.2', p2: '0.6', p3: '1.5' });
    seen.push(await readValues(sim));

    await sim.getByTestId('sim-next').click();
    await expectStep(sim, locale, 2);
    await expectValues(sim, { p1: '0.2', p2: '0.6', p3: '1.5', output: '2.3' });
    await expect(sim.getByTestId('sim-next')).toBeDisabled();
    seen.push(await readValues(sim));

    for (const step of [1, 0]) {
      await sim.getByTestId('sim-prev').click();
      await expectStep(sim, locale, step);
      expect(await readValues(sim)).toEqual(seen[step]);
    }
    for (const step of [1, 2]) {
      await sim.getByTestId('sim-next').click();
      await expectStep(sim, locale, step);
      expect(await readValues(sim)).toEqual(seen[step]);
    }
  });
}

test('AC-07 changing an input recomputes on the current step and reset restores defaults', async ({ page }) => {
  const sim = await openSimulation(page);
  await goToLastStep(sim);
  await setInput(sim, 'x1', '10');
  await expectStep(sim, 'en', 2);
  await expectValues(sim, { p1: '2', p2: '0.6', p3: '1.5', output: '4.1' });

  await sim.getByTestId('sim-reset').click();
  await expectStep(sim, 'en', 0);
  await expectInputs(sim, DEFAULT_INPUTS);
  await goToLastStep(sim);
  await expectValues(sim, { p1: '0.2', p2: '0.6', p3: '1.5', output: '2.3' });
});

test('AC-07 limit values are accepted and results are rounded only for display', async ({ page }) => {
  const sim = await openSimulation(page);
  await goToLastStep(sim);

  await setInput(sim, 'x1', '0.1');
  await setInput(sim, 'w1', '0.3');
  await expectValues(sim, { p1: '0.03', p2: '0.6', p3: '1.5', output: '2.13' });

  await setInput(sim, 'x1', '-100');
  await setInput(sim, 'w1', '100');
  await expect(sim.getByTestId('sim-input-x1')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(sim.getByTestId('sim-input-w1')).not.toHaveAttribute('aria-invalid', 'true');
  await expectValues(sim, { p1: '-10000', p2: '0.6', p3: '1.5', output: '-9997.9' });

  for (const key of ['x1', 'x2', 'x3']) await setInput(sim, key, '0');
  await expectValues(sim, { p1: '0', p2: '0', p3: '0', output: '0' });
});

test('AC-07 @desktop the wheel over a focused input scrolls the page and leaves the value', async ({ page }) => {
  const sim = await openSimulation(page);
  const input = sim.getByTestId('sim-input-x1');
  await input.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await input.click();
  await expect(input).toBeFocused();
  await input.hover();
  const before = await page.evaluate(() => window.scrollY);
  for (let notch = 0; notch < 3; notch += 1) await page.mouse.wheel(0, 100);
  await expect
    .poll(async () => ({
      value: await input.inputValue(),
      scrolled: (await page.evaluate(() => window.scrollY)) > before,
    }))
    .toEqual({ value: '1', scrolled: true });
});

test('AC-07 invalid input is flagged and the last valid result stays', async ({ page }) => {
  const sim = await openSimulation(page);
  await goToLastStep(sim);
  await setInput(sim, 'x1', '10');
  const input = sim.getByTestId('sim-input-x1');
  const valid = { p1: '2', p2: '0.6', p3: '1.5', output: '4.1' };
  await expectValues(sim, valid);

  const invalidEntries: readonly [string, () => Promise<void>][] = [
    ['empty', () => input.fill('')],
    ['above max', () => input.fill('100.1')],
    ['below min', () => input.fill('-101')],
    ['not a number', async () => {
      await input.fill('');
      await input.pressSequentially('e');
    }],
  ];
  for (const [name, enter] of invalidEntries) {
    await input.fill('10');
    await expect(input, name).not.toHaveAttribute('aria-invalid', 'true');
    await enter();
    await input.press('Tab');
    await expect(input, name).toHaveAttribute('aria-invalid', 'true');
    await expectValues(sim, valid);
    await expectStep(sim, 'en', 2);
  }

  await setInput(sim, 'x1', '20');
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  await expectValues(sim, { p1: '4', p2: '0.6', p3: '1.5', output: '6.1' });
});

test('AC-07 play advances one step per second, stops at the end and replays from the start', async ({ page }) => {
  const sim = await openSimulationWithClock(page);
  const play = sim.getByTestId('sim-play');
  const pause = sim.getByTestId('sim-pause');
  await expect(pause).toBeDisabled();

  await play.click();
  await expect(play).toBeDisabled();
  await expect(pause).toBeEnabled();
  await page.clock.runFor(900);
  await expectStep(sim, 'en', 0);
  await page.clock.runFor(200);
  await expectStep(sim, 'en', 1);
  await page.clock.runFor(10_000);
  await expectStep(sim, 'en', 2);
  await expect(play).toBeEnabled();
  await expect(pause).toBeDisabled();

  await play.click();
  await expectStep(sim, 'en', 0);
  await page.clock.runFor(1_100);
  await expectStep(sim, 'en', 1);
});

test('AC-07 pause holds the current step and reset stops playback', async ({ page }) => {
  const sim = await openSimulationWithClock(page);
  await sim.getByTestId('sim-play').click();
  await page.clock.runFor(1_100);
  await expectStep(sim, 'en', 1);
  await sim.getByTestId('sim-pause').click();
  await page.clock.runFor(5_000);
  await expectStep(sim, 'en', 1);
  await expect(sim.getByTestId('sim-play')).toBeEnabled();

  await sim.getByTestId('sim-play').click();
  await sim.getByTestId('sim-reset').click();
  await page.clock.runFor(5_000);
  await expectStep(sim, 'en', 0);
  await expect(sim.getByTestId('sim-play')).toBeEnabled();
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('AC-08 every step and result is readable without motion, by hand and by playback', async ({ page }) => {
    const sim = await openSimulationWithClock(page);
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);

    for (const [step, values] of [
      [1, { p1: '0.2', p2: '0.6', p3: '1.5' }],
      [2, { p1: '0.2', p2: '0.6', p3: '1.5', output: '2.3' }],
    ] as const) {
      await sim.getByTestId('sim-next').click();
      await expectStep(sim, 'en', step);
      await expectValues(sim, values);
      expect(await movingAnimations(sim)).toEqual([]);
    }

    await sim.getByTestId('sim-reset').click();
    await sim.getByTestId('sim-play').click();
    await page.clock.runFor(1_100);
    await expectStep(sim, 'en', 1);
    expect(await movingAnimations(sim)).toEqual([]);
    await page.clock.runFor(1_100);
    await expectStep(sim, 'en', 2);
    await expectValues(sim, { p1: '0.2', p2: '0.6', p3: '1.5', output: '2.3' });
  });
});

/** Running animations and transitions that move or fade something. Colour fades are not motion. */
function movingAnimations(sim: Locator): Promise<string[]> {
  return sim.evaluate((root) =>
    root
      .getAnimations({ subtree: true })
      .filter((animation) => animation.playState === 'running')
      .filter((animation) => Number(animation.effect?.getComputedTiming().duration) > 10)
      .map((animation) => (animation instanceof CSSTransition ? animation.transitionProperty : 'animation'))
      .filter((name) => !/color|shadow/.test(name)),
  );
}

async function openSimulation(page: Page, locale: Locale = 'en'): Promise<Locator> {
  await page.goto(lessonPath(ATTENTION, locale));
  const sim = await mountViz(page, 'weighted-sum');
  await expect(sim.getByTestId('sim-step-index')).toHaveText('1 / 3');
  return sim;
}

async function openSimulationWithClock(page: Page): Promise<Locator> {
  await page.clock.install({ time: CLOCK_START });
  const sim = await openSimulation(page);
  await page.clock.pauseAt(CLOCK_PAUSE);
  return sim;
}

async function goToLastStep(sim: Locator): Promise<void> {
  await sim.getByTestId('sim-next').click();
  await sim.getByTestId('sim-next').click();
  await expect(sim.getByTestId('sim-step-index')).toHaveText('3 / 3');
}

async function setInput(sim: Locator, key: string, value: string): Promise<void> {
  const input = sim.getByTestId(`sim-input-${key}`);
  await input.fill(value);
  await input.press('Tab');
}

async function expectStep(sim: Locator, locale: Locale, step: 0 | 1 | 2 | number): Promise<void> {
  await expect(sim.getByTestId('sim-step-index')).toHaveText(`${step + 1} / 3`);
  await expect(sim.getByTestId('sim-step-name')).toHaveText(STEP_NAMES[locale][step] ?? '');
}

async function expectInputs(sim: Locator, inputs: Readonly<Record<string, string>>): Promise<void> {
  for (const [key, value] of Object.entries(inputs)) {
    await expect(sim.getByTestId(`sim-input-${key}`)).toHaveValue(value);
  }
}

async function expectValues(sim: Locator, values: Readonly<Record<string, string>>): Promise<void> {
  await expect(sim.locator('[data-testid^="sim-value-"]')).toHaveCount(Object.keys(values).length);
  for (const [key, value] of Object.entries(values)) {
    await expect(sim.getByTestId(`sim-value-${key}`)).toHaveText(value);
  }
}

function readValues(sim: Locator): Promise<[string, string][]> {
  return sim
    .locator('[data-testid^="sim-value-"]')
    .evaluateAll((elements) =>
      elements.map((element): [string, string] => [element.getAttribute('data-testid') ?? '', element.textContent ?? '']),
    );
}
