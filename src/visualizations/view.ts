// Zoom and pan geometry for diagrams. Zoom is relative to "fit the frame" (1).
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const ZOOM_STEP = 0.25;

export interface Size {
  width: number;
  height: number;
}

/** x and y are the offset in pixels of the drawing inside the frame. */
export interface View {
  zoom: number;
  x: number;
  y: number;
}

export const FIT: View = { zoom: MIN_ZOOM, x: 0, y: 0 };

const READABLE_PX = 14;

/**
 * The first zoom step at which text of `textSize` (in the drawing's own units, `drawingWidth` wide) shows at
 * 14px or more, given how wide the drawing is when fitted.
 */
export function readableZoom(fittedWidth: number, drawingWidth: number, textSize: number): number {
  if (fittedWidth <= 0) return MIN_ZOOM;
  const needed = (READABLE_PX * drawingWidth) / (textSize * fittedWidth);
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.ceil(needed / ZOOM_STEP) * ZOOM_STEP));
}

/** The largest size with this width/height ratio that fits inside the frame. */
export function fitSize(frame: Size, ratio: number): Size {
  const width = Math.min(frame.width, frame.height * ratio);
  return { width, height: width / ratio };
}

/** Keeps the drawing inside its limits: centred while smaller than the frame, no gap once larger. */
export function clampView(view: View, frame: Size, fitted: Size): View {
  const axis = (offset: number, room: number, length: number) =>
    length <= room ? (room - length) / 2 : Math.min(0, Math.max(room - length, offset));
  return {
    zoom: view.zoom,
    x: axis(view.x, frame.width, fitted.width * view.zoom),
    y: axis(view.y, frame.height, fitted.height * view.zoom),
  };
}

/** Changes the zoom while the point `anchor` of the frame stays on the same spot of the drawing. */
export function zoomAt(
  view: View,
  zoom: number,
  frame: Size,
  fitted: Size,
  anchor = { x: frame.width / 2, y: frame.height / 2 },
): View {
  const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const scale = next / view.zoom;
  return clampView(
    { zoom: next, x: anchor.x - (anchor.x - view.x) * scale, y: anchor.y - (anchor.y - view.y) * scale },
    frame,
    fitted,
  );
}

/** Pans just far enough to show a box given in percentages of the drawing. */
export function reveal(
  view: View,
  box: { x: number; y: number; width: number; height: number },
  frame: Size,
  fitted: Size,
): View {
  const axis = (offset: number, room: number, start: number, length: number) =>
    Math.min(Math.max(offset, 0 - start), room - start - length);
  const width = fitted.width * view.zoom;
  const height = fitted.height * view.zoom;
  return clampView(
    {
      zoom: view.zoom,
      x: axis(view.x, frame.width, (box.x / 100) * width, (box.width / 100) * width),
      y: axis(view.y, frame.height, (box.y / 100) * height, (box.height / 100) * height),
    },
    frame,
    fitted,
  );
}
