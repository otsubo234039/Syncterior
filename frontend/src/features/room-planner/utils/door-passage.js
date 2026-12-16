import { wallLength } from './floor-plan.js';

// 家具が扉を通れるかどうかを判定する。
// 扉のサイズは設置済みの扉から算出する。対象は図面の開口から導出した扉・
// 玄関扉と、カタログから追加した扉・ガラス引き戸。
// 家具は運ぶときに向きを変えられるため、水平方向の小さい辺が扉の幅以下で、
// 高さが扉の高さ以下なら通れるとみなす。

const PASSAGE_TYPES = ['door', 'glassdoor'];

// 通行判定に使う扉を集める。玄関扉を先頭に並べ、
// 家具がまず玄関から部屋へ入れるかを優先して判定する。
export function passageDoors(items) {
  return (items ?? [])
    .filter(item => PASSAGE_TYPES.includes(item.type))
    .sort((a, b) => Number(b.entrance === true) - Number(a.entrance === true));
}

export function canPassThroughDoor(item, door) {
  if (!item || !door || !PASSAGE_TYPES.includes(door.type)) return true;
  return Math.min(item.w, item.d) <= door.w && item.h <= door.h;
}

// 点が多角形の内側にあるか（境界上は外側扱い）。
function pointInPolygon(p, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// 開口アイテムが属する壁について、開口の内側（床がある側）の法線を図面座標で返す。
// 両側とも床がある・どちらにもない場合は内外を一意に決められないため null。
function doorInsideNormal(door, plan) {
  if (!plan?.floors?.length || !door?.wallId) return null;
  const wall = plan.walls?.find(value => value.id === door.wallId);
  const length = wall && wallLength(wall);
  if (!Number.isFinite(length) || length <= 0) return null;
  const ux = (wall.end[0] - wall.start[0]) / length;
  const uz = (wall.end[1] - wall.start[1]) / length;
  // 開口アイテムのx/zはワールド座標（図面座標から plan.w/2, plan.d/2 を引いた値）。
  const cx = door.x + plan.w / 2, cz = door.z + plan.d / 2;
  const half = (plan.wallThickness ?? .1) * (wall.thicknessRatio ?? 1) / 2;
  const probe = half + .25;
  const inside = p => plan.floors.some(f => pointInPolygon(p, f.points));
  const plusInside = inside([cx - uz * probe, cz + ux * probe]);
  const minusInside = inside([cx + uz * probe, cz - ux * probe]);
  if (plusInside === minusInside) return null;
  return plusInside ? [-uz, ux] : [uz, -ux];
}

// 家具が扉の内側（部屋側）にあるか。内外を判定できない扉は従来通り対象にする。
export function isInsideDoor(item, door, plan) {
  const normal = doorInsideNormal(door, plan);
  if (!normal) return true;
  return (item.x - door.x) * normal[0] + (item.z - door.z) * normal[1] >= -1e-6;
}

// 玄関扉から順に判定し、最初に通れない扉を返す。
// 玄関扉は部屋の内側に置かれる家具だけが通過を必要とするため、
// 外側の家具は玄関扉の判定を飛ばす。
export function findBlockingDoor(item, doors, plan) {
  if (!item || !doors?.length) return null;
  for (const door of doors) {
    if (door.entrance === true && plan && !isInsideDoor(item, door, plan)) continue;
    if (!canPassThroughDoor(item, door)) return door;
  }
  return null;
}
