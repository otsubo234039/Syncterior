export const initialPlanView = { zoom: 1, focusX: 0.5, focusY: 0.5 };
export const MIN_PLAN_ZOOM = 0.5;
export const MAX_PLAN_ZOOM = 3;

export function zoomPlanView(view, zoom, anchor = [0.5, 0.5]) {
  if (!view || view.zoom <= 0 || !Array.isArray(anchor) || anchor.length !== 2
    || ![view.zoom, view.focusX, view.focusY, zoom, ...anchor].every(Number.isFinite)) return view;

  const nextZoom = Math.max(MIN_PLAN_ZOOM, Math.min(MAX_PLAN_ZOOM, zoom));
  if (nextZoom === view.zoom) return view;
  const delta = 1 / view.zoom - 1 / nextZoom;
  return {
    zoom: nextZoom,
    focusX: Math.max(0, Math.min(1, view.focusX + (anchor[0] - 0.5) * delta)),
    focusY: Math.max(0, Math.min(1, view.focusY + (anchor[1] - 0.5) * delta)),
  };
}

export function panPlanView(view, deltaX, deltaY) {
  if (!view || view.zoom <= 0
    || ![view.zoom, view.focusX, view.focusY, deltaX, deltaY].every(Number.isFinite)) return view;
  return {
    ...view,
    focusX: Math.max(0, Math.min(1, view.focusX - deltaX)),
    focusY: Math.max(0, Math.min(1, view.focusY - deltaY)),
  };
}
