export const initialDrawingView = { zoom: 1, x: 0, y: 0 };

export function moveDrawingView(view, x, y) {
  if (![x, y].every(Number.isFinite)) return view;
  const limit = 1 - 1 / view.zoom;
  return { ...view, x: Math.max(0, Math.min(limit, x)), y: Math.max(0, Math.min(limit, y)) };
}

export function zoomDrawingView(view, zoom, anchor = [.5, .5]) {
  if (![zoom, ...anchor].every(Number.isFinite)) return view;
  const next = Math.max(1, Math.min(4, zoom));
  const delta = 1 / view.zoom - 1 / next;
  return moveDrawingView({ ...view, zoom: next }, view.x + delta * anchor[0], view.y + delta * anchor[1]);
}
