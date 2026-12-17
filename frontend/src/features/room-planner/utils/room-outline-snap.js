import { isDrawingPoint } from './drawing-annotations.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// radius/ambiguityは画面のpxを呼び出し側で実寸へ変換する。
export function snapRoomOutlinePoint(plan, point, radius, ambiguity = 0) {
  if (!isDrawingPoint(plan, point) || !Number.isFinite(radius) || radius <= 0
    || !Number.isFinite(ambiguity) || ambiguity < 0) return null;
  const walls = (plan.walls ?? []).filter(w => isDrawingPoint(plan, w.start) && isDrawingPoint(plan, w.end) && distance(w.start, w.end) > 1e-9);
  const nodes = walls.flatMap(w => [w.start, w.end]);
  walls.forEach((a, i) => walls.slice(i + 1).forEach(b => {
    const u = a.end.map((v, k) => v - a.start[k]), v = b.end.map((n, k) => n - b.start[k]);
    const cross = (p, q) => p[0] * q[1] - p[1] * q[0], det = cross(u, v);
    if (Math.abs(det) < 1e-10) return;
    const delta = b.start.map((n, k) => n - a.start[k]), t = cross(delta, v) / det, s = cross(delta, u) / det;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) nodes.push(a.start.map((n, k) => n + t * u[k]));
  }));
  const nearby = candidates => candidates.filter(p => distance(point, p) <= radius)
    .sort((a, b) => distance(point, a) - distance(point, b) || a[0] - b[0] || a[1] - b[1]);
  // 角付近では壁への投影より端点・交点を優先する。
  let candidates = nearby(nodes);
  if (!candidates.length) candidates = nearby(walls.map(w => {
    const delta = w.end.map((n, i) => n - w.start[i]), length = delta[0] ** 2 + delta[1] ** 2;
    const t = Math.max(0, Math.min(1, ((point[0] - w.start[0]) * delta[0] + (point[1] - w.start[1]) * delta[1]) / length));
    return w.start.map((n, i) => n + t * delta[i]);
  }));
  const best = candidates[0];
  if (!best || candidates.some(p => distance(best, p) > Math.max(ambiguity, 1e-8)
    && distance(point, p) - distance(point, best) <= ambiguity)) return null;
  return [...best];
}
