// 壁の表面から外側へ、この距離まで部屋の輪郭を探す(m)。輪郭が壁から離れて描かれていても拾うための範囲。
export const WALL_ROOM_SEARCH_DISTANCE = 1.0;
const SEARCH_STEPS = [0.01, 0.03, 0.05, 0.15, 0.3, WALL_ROOM_SEARCH_DISTANCE];
const SAMPLE_SPACING = 0.1;     // 壁の長さ方向に調べる間隔(m)
const MAX_SAMPLES = 120;
const MAX_GAP = 0.4;            // 部屋の輪郭同士の隙間として埋める最大の長さ(m)

function pointInPolygon([x, z], polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// 壁パーツを、面している部屋が変わる位置で分割した区間を返す。
// 各区間は壁パーツの始点からの距離 from〜to(m)と、表(+z面)・裏(-z面)の壁テクスチャを持つ。
// 設定のある部屋がなければ、パーツ全体を1区間(front・back とも undefined)で返す。
// 部屋が重なる場合は後ろの部屋を優先する（床と同じ規則）。
export function wallSegments(piece, plan, roomWallPreset, surfaces) {
  const length = piece.size[0];
  const whole = [{ from: 0, to: length, front: undefined, back: undefined }];
  const candidates = (plan.annotations?.rooms ?? [])
    .map(room => ({ room, preset: roomWallPreset(surfaces, room.id) }))
    .filter(entry => entry.preset);
  if (!candidates.length) return whole;

  const [px, , pz] = piece.position;
  const cx = px + plan.w / 2, cz = pz + plan.d / 2;                    // 3D座標 → 図面座標
  const ax = Math.cos(piece.rotation), az = -Math.sin(piece.rotation); // 壁の長さ方向
  const nx = Math.sin(piece.rotation), nz = Math.cos(piece.rotation);  // +z面の法線
  const half = piece.size[2] / 2;
  const count = Math.max(1, Math.min(MAX_SAMPLES, Math.ceil(length / SAMPLE_SPACING)));
  const cell = length / count;

  // 壁の表面に最も近い部屋の設定を、位置ごとに調べる。
  const probe = (index, sign) => {
    const offset = (index + .5) * cell - length / 2;
    for (const step of SEARCH_STEPS) {
      const distance = half + step;
      const point = [cx + ax * offset + nx * distance * sign, cz + az * offset + nz * distance * sign];
      let found;
      for (const { room, preset } of candidates) if (pointInPolygon(point, room.points)) found = preset;
      if (found) return found;
    }
    return undefined;
  };
  const sides = [1, -1].map(sign => Array.from({ length: count }, (_, i) => probe(i, sign)));

  // 部屋の輪郭同士の小さな隙間は、両隣が定義済みのときだけ埋める。
  const maxGapCells = Math.max(1, Math.floor(MAX_GAP / cell));
  for (const values of sides) {
    for (let start = 0; start < count;) {
      if (values[start] !== undefined) { start++; continue; }
      let end = start;
      while (end < count && values[end] === undefined) end++;
      if (start > 0 && end < count && end - start <= maxGapCells) {
        const middle = start + (end - start) / 2;
        for (let i = start; i < end; i++) values[i] = i < middle ? values[start - 1] : values[end];
      }
      start = end;
    }
  }

  const [front, back] = sides;
  const segments = [];
  for (let i = 0; i < count; i++) {
    const last = segments[segments.length - 1];
    if (last && last.front === front[i] && last.back === back[i]) last.to = (i + 1) * cell;
    else segments.push({ from: i * cell, to: (i + 1) * cell, front: front[i], back: back[i] });
  }
  return segments;
}