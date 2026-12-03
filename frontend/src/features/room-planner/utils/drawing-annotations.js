import { isSimplePolygon } from './floor-plan.js';

export function isDrawingPoint(plan, point) {
  return Boolean(plan && Number.isFinite(plan.w) && plan.w > 0 && Number.isFinite(plan.d) && plan.d > 0)
    && Array.isArray(point) && point.length === 2 && point.every((n, i) =>
    Number.isFinite(n) && n >= 0 && n <= (i === 0 ? plan.w : plan.d));
}

export function drawingDistance(plan, points) {
  if (!Array.isArray(points) || points.length !== 2 || !points.every(p => isDrawingPoint(plan, p))) return null;
  const distance = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]);
  return distance >= .02 ? distance : null;
}

export const isRoomOutline = (plan, points) => isSimplePolygon(points) && points.every(p => isDrawingPoint(plan, p));

// 凹形でもラベルが範囲の外へ出ないよう、中央に近い走査線の内側へ置く。
export function roomLabelPoint(points) {
  const ys = [...new Set(points.map(p => p[1]))].sort((a, b) => a - b);
  const center = (ys[0] + ys[ys.length - 1]) / 2;
  const rows = ys.slice(1).map((y, i) => (ys[i] + y) / 2).sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
  const y = rows[0], intersections = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    if ((a[1] > y) !== (b[1] > y)) intersections.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
  });
  intersections.sort((a, b) => a - b);
  let best = [intersections[0], intersections[1]];
  for (let i = 2; i < intersections.length; i += 2) {
    if (intersections[i + 1] - intersections[i] > best[1] - best[0]) best = intersections.slice(i, i + 2);
  }
  return [(best[0] + best[1]) / 2, y];
}
