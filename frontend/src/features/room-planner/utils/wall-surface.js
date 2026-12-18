// 手動輪郭のずれを許容する距離。途中に別の壁があれば、その手前までに限る。
export const WALL_ROOM_SEARCH_DISTANCE = 1.0;
const SAMPLE_SPACING = 0.1;
const MAX_SAMPLES = 120;
const EPS = 1e-7;
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];

function pointInPolygon([x, z], polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// 離散的な数点だけでは細い未設定の部屋を飛び越すため、輪郭との交点で区間を分ける。
function roomEntry(origin, direction, polygon, limit) {
  const cuts = [0, limit];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const edge = minus(b, a), offset = minus(a, origin);
    const denominator = cross(direction, edge);
    if (Math.abs(denominator) < EPS) {
      if (Math.abs(cross(offset, direction)) < EPS) {
        for (const vertex of [a, b]) cuts.push(Math.max(0, Math.min(limit, dot(minus(vertex, origin), direction))));
      }
      continue;
    }
    const t = cross(offset, edge) / denominator;
    const u = cross(offset, direction) / denominator;
    if (t >= 0 && t <= limit && u >= -EPS && u <= 1 + EPS) cuts.push(t);
  }
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] <= EPS) continue;
    const t = (cuts[i] + cuts[i - 1]) / 2;
    if (pointInPolygon([origin[0] + direction[0] * t, origin[1] + direction[1] * t], polygon)) return cuts[i - 1];
  }
  return Infinity;
}

// 壁厚を含む矩形へのレイの入口。扉・窓も部屋の境界なので開口を通じて別室を探さない。
function wallEntry(origin, direction, wall, limit) {
  const offset = minus(origin, wall.start);
  let enter = 0, exit = limit;
  for (const [axis, low, high] of [[wall.axis, 0, wall.length], [wall.normal, -wall.half, wall.half]]) {
    const at = dot(offset, axis), speed = dot(direction, axis);
    if (Math.abs(speed) < EPS) {
      if (at < low - EPS || at > high + EPS) return Infinity;
    } else {
      const a = (low - at) / speed, b = (high - at) / speed;
      enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b));
      if (enter > exit + EPS) return Infinity;
    }
  }
  return exit > EPS ? enter : Infinity;
}

// 各壁面の最寄りの部屋を求め、その部屋の上書きだけを使う。未設定の部屋も所属判定に含める。
// 部屋が重なる場合は後ろの部屋を優先する（床と同じ規則）。未設定区間は別室の柄で補完しない。
export function wallSegments(piece, plan, roomWallPreset, surfaces) {
  const length = piece.size[0];
  const whole = [{ from: 0, to: length, front: undefined, back: undefined }];
  const candidates = (plan.annotations?.rooms ?? []).map(room => ({ room, preset: roomWallPreset(surfaces, room.id) }));
  if (!candidates.some(entry => entry.preset)) return whole;

  const center = [piece.position[0] + plan.w / 2, piece.position[2] + plan.d / 2];
  const axis = [Math.cos(piece.rotation), -Math.sin(piece.rotation)];
  const normal = [Math.sin(piece.rotation), Math.cos(piece.rotation)];
  const half = piece.size[2] / 2;
  const walls = (plan.walls ?? []).flatMap(wall => {
    const delta = minus(wall.end, wall.start), size = Math.hypot(...delta);
    if (size <= EPS) return [];
    const axis = delta.map(n => n / size), normal = [-axis[1], axis[0]];
    return [{ start: wall.start, axis, normal, length: size, half: plan.wallThickness * (wall.thicknessRatio ?? 1) / 2 }];
  }).filter(wall => {
    // 元の壁・同じ境界の重複線は自己遮蔽から除く。別の平行壁は残す。
    const coincident = Math.abs(dot(axis, wall.axis)) > .99
      && [-1, 1].every(sign => {
        const endpoint = center.map((n, i) => n + axis[i] * length / 2 * sign);
        return Math.abs(dot(minus(endpoint, wall.start), wall.normal)) <= half + wall.half + EPS;
      });
    return !coincident;
  });
  const count = Math.max(1, Math.min(MAX_SAMPLES, Math.ceil(length / SAMPLE_SPACING)));
  const cell = length / count;
  const probe = (index, sign) => {
    const offset = (index + .5) * cell - length / 2;
    const direction = normal.map(n => n * sign);
    const origin = center.map((n, i) => n + axis[i] * offset + direction[i] * (half + EPS));
    let limit = WALL_ROOM_SEARCH_DISTANCE + EPS;
    for (const wall of walls) limit = Math.min(limit, wallEntry(origin, direction, wall, limit));
    if (limit <= EPS) return undefined;
    let nearest = Infinity, found;
    for (const { room, preset } of candidates) {
      const distance = roomEntry(origin, direction, room.points, limit);
      if (Number.isFinite(distance) && distance <= nearest + EPS) { nearest = distance; found = preset; }
    }
    return found;
  };
  const segments = [];
  for (let i = 0; i < count; i++) {
    const front = probe(i, 1), back = probe(i, -1);
    const last = segments[segments.length - 1];
    if (last && last.front === front && last.back === back) last.to = (i + 1) * cell;
    else segments.push({ from: i * cell, to: (i + 1) * cell, front, back });
  }
  return segments;
}
