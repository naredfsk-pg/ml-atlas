// One zoomable view of a diagram. The page and the expanded dialog each render their own.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import type { VisualizationMeta } from './meta.ts';
import { useDiagramGestures } from './useDiagramGestures.ts';
import { useKeepFocus } from './useKeepFocus.ts';
import {
  clampView,
  FIT,
  fitSize,
  MAX_ZOOM,
  MIN_ZOOM,
  readableZoom,
  reveal,
  ZOOM_STEP,
  zoomAt,
  type Size,
  type View,
} from './view.ts';

export type DiagramMeta = Extract<VisualizationMeta, { kind: 'diagram' }>;

interface Props {
  meta: DiagramMeta;
  locale: Locale;
  /** Present on the page view only. */
  expand?: { ref: RefObject<HTMLButtonElement | null>; open: () => void };
}

const PAN_FRACTION = 0.15;

export function DiagramStage({ meta, locale, expand }: Props) {
  // Null until the reader moves it.
  const [stored, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const frame = useSize(viewport);
  const ratio = (meta.width ?? 2) / (meta.height ?? 1);
  const fitted = fitSize(frame, ratio);
  // The full-screen view opens zoomed far enough to read, which on a narrow screen is more than "fit".
  const opening =
    expand || !meta.width || !meta.labelSize
      ? FIT
      : { ...FIT, zoom: readableZoom(fitted.width, meta.width, meta.labelSize) };
  const view = clampView(stored ?? opening, frame, fitted);
  const hotspot = meta.hotspots.find((candidate) => candidate.id === selected);
  const detailId = `${meta.id}-detail${expand ? '' : '-expanded'}`;
  useKeepFocus(container);

  const zoomBy = (delta: number, anchor?: { x: number; y: number }) =>
    setView(zoomAt(view, view.zoom + delta, frame, fitted, anchor));
  const panBy = (dx: number, dy: number) => setView(clampView({ ...view, x: view.x + dx, y: view.y + dy }, frame, fitted));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return; // leave browser zoom and shortcuts alone
    const x = frame.width * PAN_FRACTION;
    const y = frame.height * PAN_FRACTION;
    const actions: Record<string, () => void> = {
      ArrowRight: () => panBy(-x, 0),
      ArrowLeft: () => panBy(x, 0),
      ArrowDown: () => panBy(0, -y),
      ArrowUp: () => panBy(0, y),
      '+': () => zoomBy(ZOOM_STEP),
      '=': () => zoomBy(ZOOM_STEP),
      '-': () => zoomBy(-ZOOM_STEP),
      '0': () => setView(FIT),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const gestures = useDiagramGestures({
    viewport,
    view,
    zoomBy,
    panTo: (next) => setView(clampView(next, frame, fitted)),
  });

  return (
    <div className="diagram" ref={container}>
      <div className="viz-toolbar">
        <button
          type="button"
          className="button"
          data-testid="diagram-zoom-out"
          data-focus-fallback="diagram-zoom-in"
          aria-label={t(locale, 'diagram.zoomOut')}
          disabled={view.zoom <= MIN_ZOOM}
          onClick={() => zoomBy(-ZOOM_STEP)}
        >
          <span aria-hidden="true">−</span>
        </button>
        <output className="diagram-zoom" aria-label={t(locale, 'diagram.zoomLevel', { percent: view.zoom * 100 })}>
          {`${view.zoom * 100}%`}
        </output>
        <button
          type="button"
          className="button"
          data-testid="diagram-zoom-in"
          data-focus-fallback="diagram-zoom-out"
          aria-label={t(locale, 'diagram.zoomIn')}
          disabled={view.zoom >= MAX_ZOOM}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          <span aria-hidden="true">+</span>
        </button>
        <button type="button" className="button" data-testid="diagram-reset" onClick={() => setView(FIT)}>
          {t(locale, 'diagram.reset')}
        </button>
        {expand && (
          <button type="button" className="button" data-testid="diagram-expand" ref={expand.ref} onClick={expand.open}>
            {t(locale, 'diagram.expand')}
          </button>
        )}
      </div>

      <div
        ref={viewport}
        className="diagram-viewport"
        style={expand ? { aspectRatio: ratio } : undefined}
        data-testid="diagram-viewport"
        data-zoom={view.zoom}
        data-pan={`${round(view.x)},${round(view.y)}`}
        data-zoomed={view.zoom > MIN_ZOOM || undefined}
        tabIndex={0}
        role="group"
        aria-label={t(locale, 'diagram.viewport', { label: meta.label[locale] })}
        onKeyDown={onKeyDown}
        {...gestures}
      >
        <div
          className="diagram-drawing"
          style={{ width: fitted.width * view.zoom, height: fitted.height * view.zoom, translate: `${view.x}px ${view.y}px` }}
        >
          {imageFailed ? (
            <p className="viz-error" role="alert">
              {t(locale, 'diagram.imageError')}
            </p>
          ) : (
            <img src={meta.src} alt={meta.label[locale]} draggable={false} onError={() => setImageFailed(true)} />
          )}
          {meta.hotspots.map((spot) => (
            <button
              key={spot.id}
              type="button"
              className="hotspot"
              style={{ left: `${spot.x}%`, top: `${spot.y}%`, width: `${spot.width}%`, height: `${spot.height}%` }}
              data-testid="diagram-hotspot"
              data-hotspot-id={spot.id}
              aria-label={spot.label[locale]}
              aria-pressed={spot.id === selected}
              aria-describedby={spot.id === selected ? detailId : undefined}
              onClick={() => setSelected(spot.id)}
              // Only for keyboard focus: panning under a pointer would move the hotspot away mid-click.
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible')) setView(reveal(view, spot, frame, fitted));
              }}
            />
          ))}
        </div>
      </div>

      <div className="diagram-detail" id={detailId} data-testid="diagram-detail" aria-live="polite">
        {hotspot ? (
          <p>
            <strong>{hotspot.label[locale]}</strong> {hotspot.detail[locale]}
          </p>
        ) : (
          <p className="hint">{t(locale, 'diagram.detailHint')}</p>
        )}
      </div>
    </div>
  );
}

const round = (n: number): number => Math.round(n * 100) / 100;

function useSize(element: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const target = element.current!;
    const measure = () => setSize({ width: target.clientWidth, height: target.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    return () => observer.disconnect();
  }, [element]);
  return size;
}
