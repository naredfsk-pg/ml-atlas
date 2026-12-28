import { expect, it } from 'vitest';
import { formatValue } from '../../simulation.ts';
import { weightedSum, type Key } from './model.ts';

const defaults = Object.fromEntries(weightedSum.inputs.map((input) => [input.key, input.defaultValue])) as Record<Key, number>;
const shown = (params: Record<Key, number>) =>
  weightedSum.compute(params).map((step) => Object.fromEntries(step.values.map((v) => [v.key, formatValue(v.value)])));

it('accumulates the values step by step', () => {
  expect(shown(defaults)).toEqual([
    {},
    { p1: '0.2', p2: '0.6', p3: '1.5' },
    { p1: '0.2', p2: '0.6', p3: '1.5', output: '2.3' },
  ]);
});

it('recomputes from the given inputs without keeping state', () => {
  expect(shown({ ...defaults, x1: 10 })[2]).toEqual({ p1: '2', p2: '0.6', p3: '1.5', output: '4.1' });
  expect(shown(defaults)[2]?.output).toBe('2.3');
});

it('keeps full precision until display', () => {
  const output = weightedSum.compute(defaults)[2]?.values.at(-1)?.value;
  expect(output).toBeCloseTo(2.3, 12);
  expect(shown({ ...defaults, x1: -100, w1: 100 })[2]?.output).toBe('-9997.9');
});

it('never displays a negative zero', () => {
  expect(formatValue(-0.00001)).toBe('0');
});
