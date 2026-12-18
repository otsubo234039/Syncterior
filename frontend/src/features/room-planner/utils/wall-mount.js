import { fitsFloorPlan } from './floor-plan-furniture.js';
import { constrainFurnitureToRoom } from './furniture-bounds.js';

const EPS = 1e-8;
// プリセット外周壁は厚さ0.09mで部屋の辺を中心線とする。両端には直交する壁があるため半分だけ内側へ寄せる。
const PRESET_WALL_HALF = .045;

// 壁をワールド座標の線分へ正規化する。customPlanは図面座標(0〜w,0〜d)を中心座標へ戻す。
function mountWalls(plan) {
  if (plan.floors) {
    return plan.walls.map(wall => ({
      id: wall.id,
      ax: wall.start[0] - plan.w / 2, az: wall.start[1] - plan.d / 2,
      bx: wall.end[0] - plan.w / 2, bz: wall.end[1] - plan.d / 2,
      half: plan.wallThickness * (wall.thicknessRatio ?? 1) / 2,
      margin: 0,
    })).filter(wall => Math.hypot(wall.bx - wall.ax, wall.bz - wall.az) > EPS);
  }
  const w = plan.w / 2, d = plan.d / 2;
  return [
    { id: 'north', ax: -w, az: -d, bx: w, bz: -d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF },
    { id: 'south', ax: -w, az: d, bx: w, bz: d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF },
    { id: 'west', ax: -w, az: -d, bx: -w, bz: d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF },
    { id: 'east', ax: w, az: -d, bx: w, bz: d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF },
  ];
}

function wallMetrics(wall) {
  const dx = wall.bx - wall.ax, dz = wall.bz - wall.az;
  const length = Math.hypot(dx, dz);
  return { dx: dx / length, dz: dz / length, length };
}

// 家具中心の壁への射影。家具の半幅＋端の壁厚を除いた範囲へクランプする。
function projectOnWall(item, wall) {
  const { dx, dz, length } = wallMetrics(wall);
  const raw = (item.x - wall.ax) * dx + (item.z - wall.az) * dz;
  const lo = item.w / 2 + wall.margin;
  const hi = length - item.w / 2 - wall.margin;
  if (hi < lo - EPS) return null;
  return { s: Math.min(hi, Math.max(lo, raw)), lo, hi };
}

function distanceToWall(item, wall) {
  const { dx, dz, length } = wallMetrics(wall);
  const along = Math.min(length, Math.max(0, (item.x - wall.ax) * dx + (item.z - wall.az) * dz));
  return Math.hypot(item.x - (wall.ax + dx * along), item.z - (wall.az + dz * along));
}

// side=±1で壁の両側を試し、家具の前面(+Z)が部屋側を向く回転を返す。
function poseOnWall(item, wall, s, side) {
  const { dx, dz } = wallMetrics(wall);
  const nx = -dz * side, nz = dx * side;
  // ガラス引き戸は壁に埋め込むように壁の中央に配置する。
  const reach = item.type === 'glassdoor' ? wall.half : wall.half + item.d / 2;
  return {
    x: wall.ax + dx * s + nx * reach,
    z: wall.az + dz * s + nz * reach,
    rot: (Math.atan2(nx, nz) + Math.PI * 2) % (Math.PI * 2),
  };
}

function poseValid(item, pose, plan) {
  const candidate = { ...item, ...pose };
  if (plan.floors) return fitsFloorPlan(candidate, plan);
  const bounded = constrainFurnitureToRoom(candidate, plan);
  return Boolean(bounded)
    && Math.abs(bounded.x - candidate.x) < 1e-9 && Math.abs(bounded.z - candidate.z) < 1e-9;
}

function sCandidates(proj) {
  const mid = (proj.lo + proj.hi) / 2;
  const span = proj.hi - proj.lo;
  return [...new Set([proj.s, mid, proj.lo, proj.hi,
    proj.lo + span * .25, proj.lo + span * .75]
    .map(s => Math.min(proj.hi, Math.max(proj.lo, s))))]
    .sort((a, b) => Math.abs(a - proj.s) - Math.abs(b - proj.s));
}

// 壁掛け家具の有効な取付位置を、近い壁から順に探す。追加・ドラッグ・数値移動で共通。
export function findWallMountPosition(item, plan, acceptPose = () => true) {
  if (!plan || ![item.x, item.z, item.w, item.d].every(Number.isFinite) || item.w <= 0 || item.d <= 0) return null;
  const walls = mountWalls(plan)
    .map(wall => ({ wall, proj: projectOnWall(item, wall) }))
    .filter(entry => entry.proj)
    .sort((a, b) => distanceToWall(item, a.wall) - distanceToWall(item, b.wall));
  for (const { wall, proj } of walls) {
    for (const s of sCandidates(proj)) {
      for (const side of [1, -1]) {
        const pose = poseOnWall(item, wall, s, side);
        if (acceptPose(pose) && poseValid(item, pose, plan)) return pose;
      }
    }
  }
  return null;
}

// 扉・ガラス引き戸を図面の開口として置く位置を探す。
// 最寄りの壁のうち、開口が壁に収まり既存の開口と重ならないものを返す。
// excludeOpeningId は移動中の開口自身で、自分との重なり判定から除く。
export function findOpeningPlacement(item, plan, excludeOpeningId) {
  if (!plan?.walls?.length || ![item.x, item.z, item.w].every(Number.isFinite) || item.w <= 0) return null;
  const candidates = mountWalls(plan)
    .map(wall => ({ wall, proj: projectOnWall(item, wall) }))
    .filter(entry => entry.proj)
    .sort((a, b) => distanceToWall(item, a.wall) - distanceToWall(item, b.wall));
  for (const { wall, proj } of candidates) {
    const source = plan.walls.find(value => value.id === wall.id);
    const openings = source?.openings ?? [];
    for (const s of sCandidates(proj)) {
      const offset = s - item.w / 2;
      const overlaps = openings.some(o => o.id !== excludeOpeningId
        && offset < o.offset + o.width - EPS && offset + item.w > o.offset + EPS);
      if (!overlaps) return { wallId: wall.id, offset, width: item.w };
    }
  }
  return null;
}

const normRot = rot => ((rot % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

// 90°回転は壁に沿った向き替えではなく、次の壁への付け替えとして扱う。
export function rotateWallMountPose(item, plan) {
  const poses = [];
  for (const wall of mountWalls(plan)) {
    const proj = projectOnWall(item, wall);
    if (!proj) continue;
    for (const side of [1, -1]) {
      const pose = poseOnWall(item, wall, proj.s, side);
      if (poseValid(item, pose, plan)) poses.push(pose);
    }
  }
  if (!poses.length) return null;
  const current = poses.findIndex(pose => Math.abs(normRot(pose.rot) - normRot(item.rot)) < .05)
    ?? poses.findIndex(pose => Math.hypot(pose.x - item.x, pose.z - item.z) < .5) ?? 0;
  return poses[(current + 1) % poses.length];
}
