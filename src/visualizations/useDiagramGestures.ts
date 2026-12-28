// Pointer and touch input on a diagram: drag to pan, Ctrl+wheel and pinch to zoom.
import { useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { ZOOM_STEP, type View } from './view.ts';

const DRAG_THRESHOLD = 4;
const WHEEL_THRESHOLD = 40;

interface Options {
  viewport: RefObject<HTMLDivElement | null>;
  view: View;
  zoomBy: (delta: number, anchor: { x: number; y: number }) => void;
  panTo: (view: View) => void;
}

export function useDiagramGestures({ viewport, view, zoomBy, panTo }: Options) {
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const wheel = useRef(0);

  // React registers wheel and touch listeners as passive, so preventDefault needs native ones. They are
  // attached again after every render to see the current view.
  useEffect(() => {
    const element = viewport.current!;
    const anchorAt = (x: number, y: number) => {
      const box = element.getBoundingClientRect();
      return { x: x - box.left, y: y - box.top };
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return; // a plain wheel scrolls the page
      event.preventDefault();
      wheel.current += event.deltaY;
      if (Math.abs(wheel.current) < WHEEL_THRESHOLD) return;
      zoomBy(wheel.current < 0 ? ZOOM_STEP : -ZOOM_STEP, anchorAt(event.clientX, event.clientY));
      wheel.current = 0;
    };
    const onTouchMove = (event: TouchEvent) => {
      const [first, second] = event.touches;
      if (!first || !second) return;
      event.preventDefault();
      drag.current = null;
      const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
      pinch.current ??= { distance, zoom: view.zoom };
      const wanted = Math.round((pinch.current.zoom * distance) / pinch.current.distance / ZOOM_STEP) * ZOOM_STEP;
      if (wanted === view.zoom) return;
      zoomBy(wanted - view.zoom, anchorAt((first.clientX + second.clientX) / 2, (first.clientY + second.clientY) / 2));
    };
    const onTouchEnd = () => {
      pinch.current = null;
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('touchend', onTouchEnd);
    element.addEventListener('touchcancel', onTouchEnd);
    return () => {
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchEnd);
    };
  });

  return {
    onPointerDown: (event: PointerEvent) => {
      // A second finger belongs to a pinch, not to the drag the first one started.
      if (event.button === 0 && event.isPrimary) {
        drag.current = { x: event.clientX, y: event.clientY, view, moved: false };
      }
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const start = drag.current;
      if (!start || !event.isPrimary || event.buttons === 0) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!start.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
      start.moved = true;
      panTo({ ...start.view, x: start.view.x + dx, y: start.view.y + dy });
    },
    // Releasing a drag over a hotspot must not select it. Keyboard clicks have detail 0 and always count.
    onClickCapture: (event: MouseEvent) => {
      if (event.detail > 0 && drag.current?.moved) event.stopPropagation();
      drag.current = null;
    },
  };
}
