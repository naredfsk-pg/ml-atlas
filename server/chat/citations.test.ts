import { describe, expect, it } from 'vitest';
import { createMarkerStream } from './citations.ts';

function stream(input: string, chunkSize: number): { output: string; maxHeld: number } {
  const markers = createMarkerStream();
  let output = '';
  let maxHeld = 0;
  for (let end = chunkSize; end - chunkSize < input.length; end += chunkSize) {
    output += markers.push(input.slice(end - chunkSize, end));
    // Only meaningful for input that is never rewritten.
    maxHeld = Math.max(maxHeld, Math.min(end, input.length) - output.length);
  }
  return { output: output + markers.flush(), maxHeld };
}

describe('marker stream on pathological model output', () => {
  // A backtracking pattern blocks the event loop, so these fail by taking seconds or never returning.
  it.each<[string, string]>([
    ['16 commas', `[S1${' , '.repeat(16)}x`],
    ['many commas', `[S1${' , '.repeat(100_000)}x`],
    ['long whitespace', `[${' '.repeat(300_000)}x`],
    ['unclosed group', `[S1${',S2'.repeat(100_000)}`],
    ['long digit run', `[S${'9'.repeat(300_000)}`],
    ['many open brackets', '['.repeat(300_000)],
  ])('%s passes through in linear time, whole and in pieces', (_name, input) => {
    const started = performance.now();
    expect(stream(input, input.length).output).toBe(input);
    const pieces = stream(input, 7);
    expect(pieces.output).toBe(input);
    expect(pieces.maxHeld).toBeLessThanOrEqual(200);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('still rewrites a long group of every section id split one character at a time', () => {
    expect(stream('a [S1, S2, S3, S4, S5, S6] b', 1).output).toBe('a [S1][S2][S3][S4][S5][S6] b');
  });
});
