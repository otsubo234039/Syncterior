import { wallLength } from './floor-plan.js';
import { furnitureRectanglesOverlap } from './floor-plan-furniture.js';

const TWO_PI = Math.PI * 2;
const EPS = 1e-9;

export const isWallBackedItem = item => item?.wallBacked === true;

// プリセット間取りを同等の図面データへ変換する。外周4壁・矩形の床・同じ高さを持つ。
export function floorPlanFromPreset(preset) {
  const { w, d, h } = preset;
  return {
    version: 1,
    name: (preset.name || '間取り').slice(0, 80),
    w, d, h,
    wallThickness: .09,
    floors: [{ id: 'floor', kind: 'room', points: [[0, 0], [w, 0], [w, d], [0, d]] }],
    walls: [
      { id: 'wall-n', start: [0, 0], end: [w, 0], openings: [] },
      { id: 'wall-e', start: [w, 0], end: [w, d], openings: [] },
      { id: 'wall-s', start: [w, d], end: [0, d], openings: [] },
      { id: 'wall-w', start: [0, d], end: [0, 0], openings: [] },
    ],
  };
}

// 頂点がいずれかの床多角形の内側（境界を含む）にあるか調べる。
function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j], b = polygon[i];
    const cross = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
    if (Math.abs(cross) < EPS
      && point[0] >= Math.min(a[0], b[0]) - EPS && point[0] <= Math.max(a[0], b[0]) + EPS
      && point[1] >= Math.min(a[1], b[1]) - EPS && point[1] <= Math.max(a[1], b[1]) + EPS) return true;
    if ((a[1] > point[1]) !== (b[1] > point[1])
      && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

const orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// 線分同士が「内部同士で交差」または「線上で重なる」場合だけ競合とする。
// 端点どうしの接触（T字・コーナー）は許可する。
function segmentsConflict(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d);
  const o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS))
    && ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))) return true;
  if (Math.abs(o1) < EPS && Math.abs(o2) < EPS) {
    // 共線：射影区間が正の長さで重なるか調べる。
    const axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
    const lo = Math.min(a[axis], b[axis]), hi = Math.max(a[axis], b[axis]);
    const cLo = Math.min(c[axis], d[axis]), cHi = Math.max(c[axis], d[axis]);
    return Math.min(hi, cHi) - Math.max(lo, cLo) > EPS;
  }
  return false;
}

function doorOpening(length, itemId, plan) {
  const width = Math.min(.9, length * .6);
  return { id: `opening-${itemId}`, kind: 'door', offset: (length - width) / 2, width, bottom: 0, height: Math.min(2, plan.h) };
}

// 家具アイテムの姿勢（中心座標・Y回転）から壁セグメント（図面座標）を作る。
// existingWall を渡すと開口・IDを維持したまま幾何だけを更新する。
export function wallFromItem(item, plan, existingWall) {
  const cx = item.x + plan.w / 2;
  const cz = item.z + plan.d / 2;
  const dx = Math.cos(item.rot), dz = -Math.sin(item.rot);
  const half = item.w / 2;
  return {
    id: existingWall?.id ?? item.wallId ?? `wall-${item.id}`,
    start: [cx - dx * half, cz - dz * half],
    end: [cx + dx * half, cz + dz * half],
    openings: existingWall?.openings ?? (item.type === 'doorwall' ? [doorOpening(item.w, item.id, plan)] : []),
  };
}

const clampPoint = (plan, p) => [Math.min(plan.w, Math.max(0, p[0])), Math.min(plan.d, Math.max(0, p[1]))];

// 端の丸め誤差だけを丸めて isFloorPlan の厳密な範囲検証を満たす。範囲外は wallSegmentFits が先に拒否する。
function clampWall(wall, plan) {
  return { ...wall, start: clampPoint(plan, wall.start), end: clampPoint(plan, wall.end) };
}

// 壁セグメントから家具アイテムの姿勢を逆算する。items[]側のキャッシュ値の正本は常に壁。
export function poseFromWall(wall, plan) {
  const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1];
  const rot = ((Math.atan2(-dz, dx) % TWO_PI) + TWO_PI) % TWO_PI;
  return {
    x: (wall.start[0] + wall.end[0]) / 2 - plan.w / 2,
    z: (wall.start[1] + wall.end[1]) / 2 - plan.d / 2,
    rot,
    w: Math.hypot(dx, dz),
    d: plan.wallThickness * (wall.thicknessRatio ?? 1),
    h: plan.h,
  };
}

const BOUNDS_EPSILON = 1e-6;
const inPlanBounds = (plan, p) => p[0] >= -BOUNDS_EPSILON && p[0] <= plan.w + BOUNDS_EPSILON && p[1] >= -BOUNDS_EPSILON && p[1] <= plan.d + BOUNDS_EPSILON;
const insideFloors = (plan, p) => plan.floors.some(floor => pointInPolygon(p, floor.points));

function edgesOf(points) {
  return points.map((point, i) => [point, points[(i + 1) % points.length]]);
}

// 壁として配置できるか：図面内・床の上・他の壁や床の輪郭と内部交差しない。
export function wallSegmentFits(item, plan, ignoreWallId) {
  const wall = wallFromItem(item, plan);
  if (![wall.start, wall.end].every(p => inPlanBounds(plan, p)) || wallLength(wall) < .02 - EPS) return false;
  const middle = [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2];
  if (![wall.start, wall.end, middle].every(p => insideFloors(plan, p))) return false;
  for (const floor of plan.floors) {
    if (edgesOf(floor.points).some(([a, b]) => segmentsConflict(wall.start, wall.end, a, b))) return false;
  }
  return !(plan.walls ?? []).some(other => other.id !== ignoreWallId
    && segmentsConflict(wall.start, wall.end, other.start, other.end));
}

// 追加候補の位置と向きを探す。中央からの距離順に試し、見つからなければnull。
// occupied の通常家具と重なる候補は除く（壁家具どうしは壁判定が担う）。
export function findWallItemPosition(item, plan, occupied = []) {
  const rotations = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
  const step = Math.max(.15, Math.max(plan.w, plan.d) / 80);
  const furniture = occupied.filter(value => value.wallBacked !== true);
  const candidates = [];
  for (let z = -plan.d / 2; z <= plan.d / 2; z += step) {
    for (let x = -plan.w / 2; x <= plan.w / 2; x += step) {
      candidates.push({ x, z, distance: x * x + z * z });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  for (const rotation of rotations) {
    for (const { x, z } of candidates) {
      const candidate = { ...item, x, z, rot: rotation };
      if (wallSegmentFits(candidate, plan)
        && !furniture.some(other => furnitureRectanglesOverlap(candidate, other, [...furniture, candidate]))) {
        return { x, z, rot: rotation };
      }
    }
  }
  return null;
}

// 家具アイテムの姿勢変更を壁へ反映する。配置不可・開口が壁長に収まらない場合はnull。
export function wallItemUpdate(item, plan) {
  const existing = plan?.walls?.find(wall => wall.id === item.wallId);
  if (!existing) return null;
  if (!wallSegmentFits(item, plan, item.wallId)) return null;
  const wall = clampWall(wallFromItem(item, plan, existing), plan);
  const length = wallLength(wall);
  const openingsFit = wall.openings.every(opening => opening.offset >= -EPS
    && opening.offset + opening.width <= length + EPS
    && opening.bottom + opening.height <= plan.h + EPS);
  if (!openingsFit) return null;
  return { item: { ...item, ...poseFromWall(wall, plan) }, wall };
}

// 追加時：壁セグメントを生成し、ハンドル側の姿勢キャッシュを揃える。
export function buildWallItem(item, plan) {
  if (plan.walls.length >= 300 || !wallSegmentFits(item, plan)) return null;
  const wall = clampWall(wallFromItem(item, plan), plan);
  return { item: { ...item, wallId: wall.id, ...poseFromWall(wall, plan) }, wall };
}

// customPlan差し替え時：壁を失ったハンドルを捨て、残った壁の姿勢を壁に合わせる。
export function syncWallItems(items, plan) {
  return items.flatMap(item => {
    if (!isWallBackedItem(item)) return [item];
    const wall = plan.walls.find(value => value.id === item.wallId);
    return wall ? [{ ...item, ...poseFromWall(wall, plan) }] : [];
  });
}

// isRoomLayout用：ハンドルの姿勢キャッシュが壁と一致するか検べる。
export function wallItemConsistent(item, plan) {
  if (!plan || typeof item.wallId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.wallId)) return false;
  const wall = plan.walls.find(value => value.id === item.wallId);
  if (!wall) return false;
  const pose = poseFromWall(wall, plan);
  const rot = ((item.rot % TWO_PI) + TWO_PI) % TWO_PI;
  return Math.abs(pose.x - item.x) < 1e-6 && Math.abs(pose.z - item.z) < 1e-6
    && Math.abs(pose.rot - rot) < 1e-6
    && ['w', 'd', 'h'].every(key => Math.abs(pose[key] - item[key]) < 1e-6);
}
