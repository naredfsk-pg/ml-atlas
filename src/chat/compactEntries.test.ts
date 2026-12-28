import { expect, it } from 'vitest';
import { compactEntries } from './compactEntries.ts';

const entries = (pairs: [string, string][]) => pairs.map(([label, value]) => ({ label, value }));

it('groups numbered labels and keeps every value', () => {
  const snapshot = entries([['x1', '1'], ['x2', '2'], ['w1', '0.2'], ['w2', '0.3'], ['output', '2.3']]);
  expect(compactEntries(snapshot)).toBe('x = 1, 2 · w = 0.2, 0.3 · output = 2.3');
});

it('leaves labels that only look alike apart', () => {
  expect(compactEntries(entries([['x', '1'], ['x1', '2'], ['7', '3']]))).toBe('x = 1 · x = 2 · 7 = 3');
});
