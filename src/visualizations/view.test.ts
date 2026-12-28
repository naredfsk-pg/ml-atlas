import { expect, it } from 'vitest';
import { clampView, FIT, fitSize, readableZoom, reveal, zoomAt } from './view.ts';

const frame = { width: 400, height: 200 };

it('fits inside the frame on the tighter axis', () => {
  expect(fitSize(frame, 2)).toEqual({ width: 400, height: 200 });
  expect(fitSize({ width: 400, height: 600 }, 2)).toEqual({ width: 400, height: 200 });
  expect(fitSize({ width: 900, height: 200 }, 2)).toEqual({ width: 400, height: 200 });
});

it('centres a drawing smaller than the frame and never leaves a gap when larger', () => {
  expect(clampView(FIT, { width: 400, height: 600 }, frame)).toEqual({ zoom: 1, x: 0, y: 200 });
  expect(clampView({ zoom: 2, x: 50, y: -900 }, frame, frame)).toEqual({ zoom: 2, x: 0, y: -200 });
});

it('zooms around the centre and stays within 1 to 4', () => {
  expect(zoomAt(FIT, 2, frame, frame)).toEqual({ zoom: 2, x: -200, y: -100 });
  expect(zoomAt(FIT, 9, frame, frame).zoom).toBe(4);
  expect(zoomAt(zoomAt(FIT, 2, frame, frame), 0, frame, frame)).toEqual(FIT);
});

it('pans to reveal a box that is out of sight', () => {
  const zoomed = zoomAt(FIT, 2, frame, frame);
  expect(reveal(zoomed, { x: 0, y: 0, width: 20, height: 20 }, frame, frame)).toEqual({ zoom: 2, x: 0, y: 0 });
  expect(reveal(zoomed, { x: 45, y: 45, width: 10, height: 10 }, frame, frame)).toEqual(zoomed);
});

it('opens at the first zoom step where the smallest label reaches 14px', () => {
  expect(readableZoom(358, 800, 24)).toBe(1.5); // 10.7px fitted
  expect(readableZoom(700, 800, 24)).toBe(1);
  expect(readableZoom(100, 800, 24)).toBe(4);
  expect(readableZoom(0, 800, 24)).toBe(1);
});
