import { wallPieces } from './floor-plan.js';
import { catalog } from '../data/catalog.js';

const EPS = 1e-8;
// surface/tabletop等の種別フラグはカタログが正本。フラグ導入前の保存データには
// フィールドが無いため、アイテム側の値またはカタログ定義のどちらかで判定する。
const catalogFlags = new Map(catalog.map(entry => [entry.type, entry]));
export const hasFurnitureFlag = (item, key) => item?.[key] === true || catalogFlags.get(item?.type)?.[key] === true;
export const surfaceItems = items => (items ?? []).filter(item => hasFurnitureFlag(item, 'surface'));

// 棚（shelfTiersを持つsurface）は段ごとの支持高さを持つ。
// levelYs[i] は i 段目の上面の高さで、段間隔は一様。棚の天板は最上段（item.h）。
const shelfTierInfo = surface => {
  const entry = catalogFlags.get(surface?.type);
  const tiers = Number.isInteger(entry?.shelfTiers) && entry.shelfTiers > 0 ? entry.shelfTiers : 0;
  if (!tiers || !Number.isFinite(surface.h)) return null;
  return { tiers,
    levelYs: Array.from({ length: tiers }, (_, i) => surface.h * (i + 1) / (tiers + 1)),
    gap: surface.h / (tiers + 1),
    insetX: Number.isFinite(entry.shelfInsetX) ? entry.shelfInsetX : .1,
    insetZ: Number.isFinite(entry.shelfInsetZ) ? entry.shelfInsetZ : .08 };
};

// item.shelfLevel が有効な段番号で、かつその段に収まる高さなら段上面。
// 未指定は棚の中（1段目）を既定とし、-1 や範囲外・高さ超過は棚の天板にする。
const shelfSupportBase = (surface, shelf, item) => {
  const requested = item.shelfLevel === undefined ? 0 : item.shelfLevel;
  const level = Number.isInteger(requested) && requested >= 0 && requested < shelf.tiers
    && item.h <= shelf.gap - .02 ? requested : -1;
  return { base: level >= 0 ? shelf.levelYs[level] : surface.h,
    tierIndex: level >= 0 ? level : null, usableW: level >= 0 ? surface.w - shelf.insetX : surface.w,
    usableD: level >= 0 ? surface.d - shelf.insetZ : surface.d };
};
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
function corners(x, z, w, d, rotation) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]
    .map(([a,b]) => [x+a*c+b*s,z-a*s+b*c]);
}
function contains(point, polygon) {
  let inside = false;
  for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[j], b=polygon[i], edge=sub(b,a), delta=sub(point,a);
    if (Math.abs(cross(edge,delta)) < EPS && delta[0]*edge[0]+delta[1]*edge[1] >= -EPS
      && delta[0]*edge[0]+delta[1]*edge[1] <= edge[0]**2+edge[1]**2+EPS) return true;
    if ((a[1]>point[1]) !== (b[1]>point[1])
      && point[0] < (b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
  }
  return inside;
}
// 辺を床の境界との交点で分ける。四隅だけの判定では凹部をまたいでしまう。
export function polygonContained(rect, polygon) {
  if (!rect.every(point => contains(point,polygon))) return false;
  return rect.every((a,i) => {
    const edge=sub(rect[(i+1)%rect.length],a), cuts=[0,1];
    polygon.forEach((b,j) => {
      const other=sub(polygon[(j+1)%polygon.length],b), denominator=cross(edge,other);
      if (Math.abs(denominator)<EPS) return;
      const delta=sub(b,a), t=cross(delta,other)/denominator, u=cross(delta,edge)/denominator;
      if (t>0 && t<1 && u>=0 && u<=1) cuts.push(t);
    });
    cuts.sort((a,b)=>a-b);
    return cuts.slice(1).every((t,j) => {
      const middle=(t+cuts[j])/2;
      return contains([a[0]+edge[0]*middle,a[1]+edge[1]*middle],polygon);
    });
  });
}
function overlaps(a,b) {
  return [...a,...b].every((point,i) => {
    const polygon=i<4?a:b, index=i%4, edge=sub(polygon[(index+1)%4],point);
    const axis=[-edge[1],edge[0]];
    const project=poly=>poly.map(p=>p[0]*axis[0]+p[1]*axis[1]);
    const pa=project(a),pb=project(b);
    return Math.min(...pa)<Math.max(...pb)-EPS && Math.min(...pb)<Math.max(...pa)-EPS;
  });
}
const validRect = item => item && ['x','z','w','d','rot'].every(key => Number.isFinite(item[key]))
  && item.w > 0 && item.d > 0;

// 天板（surface）の上に載る家具（tabletop）の支持面を返す。外形全体が天板の
// w×d に収まるものだけを対象にし、床・別の天板・壁掛けは支持面にしない。
export function furnitureSupport(item, surfaces) {
  if (!hasFurnitureFlag(item, 'tabletop') || hasFurnitureFlag(item, 'wallMount') || item.wallBacked === true || !validRect(item)) return null;
  const rect = corners(item.x, item.z, item.w, item.d, item.rot);
  let support = null, area = Infinity;
  for (const other of surfaces ?? []) {
    if (!other || other === item || !hasFurnitureFlag(other, 'surface') || other.wallBacked === true
      || hasFurnitureFlag(other, 'flat') || hasFurnitureFlag(other, 'wallMount') || !validRect(other)) continue;
    // 棚はまず指定の段で判定し、内法に収まらなければ天板へフォールバックする。
    const shelf = shelfTierInfo(other);
    const c = Math.cos(other.rot), s = Math.sin(other.rot);
    const fits = (uw, ud) => rect.every(([x, z]) => {
      const dx = x - other.x, dz = z - other.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      return Math.abs(lx) <= uw / 2 + EPS && Math.abs(lz) <= ud / 2 + EPS;
    });
    const topTarget = { base: other.h, tierIndex: null, usableW: other.w, usableD: other.d };
    const target = shelf ? shelfSupportBase(other, shelf, item) : topTarget;
    const chosen = shelf && !fits(target.usableW, target.usableD) ? topTarget : target;
    if (!fits(chosen.usableW, chosen.usableD)) continue;
    if (other.w * other.d < area) {
      support = shelf ? { ...other, h: chosen.base, tierIndex: chosen.tierIndex, shelfTiers: shelf.tiers } : other;
      area = other.w * other.d;
    }
  }
  return support;
}

// 天板の上へスナップする。自分の中心が天板の範囲（自分のはみ出し分を含む）に
// あるとき、外形全体が収まる最寄りの位置へ補正する。収まらない天板は対象外。
export function snapFurnitureToSurface(item, surfaces) {
  if (!hasFurnitureFlag(item, 'tabletop') || !validRect(item)) return null;
  const rel = item.rot;
  let best = null, bestDistance = Infinity;
  for (const surface of surfaces ?? []) {
    if (!surface || surface === item || !hasFurnitureFlag(surface, 'surface') || surface.wallBacked === true
      || hasFurnitureFlag(surface, 'flat') || hasFurnitureFlag(surface, 'wallMount') || !validRect(surface)) continue;
    const sc = Math.cos(surface.rot), ss = Math.sin(surface.rot);
    const dx = item.x - surface.x, dz = item.z - surface.z;
    const lx = dx * sc - dz * ss, lz = dx * ss + dz * sc;
    const delta = rel - surface.rot;
    const dc = Math.cos(delta), ds = Math.sin(delta);
    const ex = (item.w * Math.abs(dc) + item.d * Math.abs(ds)) / 2;
    const ez = (item.w * Math.abs(ds) + item.d * Math.abs(dc)) / 2;
    // 棚は側板・背板の内法に収める。天板置きも含めて一律に内側へ寄せる。
    const shelf = shelfTierInfo(surface);
    const usableW = shelf ? surface.w - shelf.insetX : surface.w;
    const usableD = shelf ? surface.d - shelf.insetZ : surface.d;
    const limX = usableW / 2 - ex, limZ = usableD / 2 - ez;
    if (limX < -EPS || limZ < -EPS) continue;
    if (Math.abs(lx) > usableW / 2 + ex + EPS || Math.abs(lz) > usableD / 2 + ez + EPS) continue;
    const cx = Math.min(Math.max(lx, -limX), limX);
    const cz = Math.min(Math.max(lz, -limZ), limZ);
    const distance = (cx - lx) ** 2 + (cz - lz) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: surface.x + cx * sc + cz * ss, z: surface.z - cx * ss + cz * sc };
    }
  }
  return best ? { ...item, ...best } : null;
}

// 家具の底面の高さ。天板に収まる卓上家具は支持面の天板高さ、それ以外は床の0。
const itemBase = (item, surfaces) => furnitureSupport(item, surfaces)?.h ?? 0;
const heightOverlap = (a, b, surfaces) => {
  const aBase = itemBase(a, surfaces), bBase = itemBase(b, surfaces);
  const aH = Number.isFinite(a.h) && a.h > 0 ? a.h : 0;
  const bH = Number.isFinite(b.h) && b.h > 0 ? b.h : 0;
  return Math.min(aBase + aH, bBase + bH) - Math.max(aBase, bBase) > EPS;
};

export function furnitureRectanglesOverlap(a, b, items = null) {
  if (a.id && b.id && a.id === b.id) return false;
  // 床に寝かせるラグ・床材と壁掛けの窓・額縁は、他の家具の下や壁面に重なってよい。
  if (hasFurnitureFlag(a, 'flat') || hasFurnitureFlag(b, 'flat')
    || hasFurnitureFlag(a, 'wallMount') || hasFurnitureFlag(b, 'wallMount')) return false;
  if (!validRect(a) || !validRect(b)) return false;
  if (items) {
    const surfaces = surfaceItems(items);
    // 天板・棚の段に載る家具は支持面そのものとは干渉しない（棚の段は棚の内部）。
    if (furnitureSupport(a, surfaces)?.id === b.id || furnitureSupport(b, surfaces)?.id === a.id) return false;
    if (!heightOverlap(a, b, surfaces)) return false;
  }
  return overlaps(
    corners(a.x,a.z,a.w,a.d,a.rot),
    corners(b.x,b.z,b.w,b.d,b.rot),
  );
}

// 追加位置の探索では支持面と各家具の高さを一度だけ計算して使い回す。
export function furnitureCollisionIndex(items) {
  const list = items ?? [];
  const surfaces = surfaceItems(list);
  const entries = [];
  for (const item of list) {
    if (!validRect(item)) continue;
    const support = furnitureSupport(item, surfaces);
    entries.push({ item, rect: corners(item.x, item.z, item.w, item.d, item.rot),
      base: support?.h ?? 0, supportId: support?.id ?? null });
  }
  return { surfaces, entries };
}

function entryOverlap(a, b) {
  if (a.item.id && b.item.id && a.item.id === b.item.id) return false;
  if (hasFurnitureFlag(a.item, 'flat') || hasFurnitureFlag(b.item, 'flat')
    || hasFurnitureFlag(a.item, 'wallMount') || hasFurnitureFlag(b.item, 'wallMount')) return false;
  // 天板・棚の段に載る家具は支持面そのものとは干渉しない。
  if (a.supportId != null && a.supportId === b.item.id) return false;
  if (b.supportId != null && b.supportId === a.item.id) return false;
  const aH = Number.isFinite(a.item.h) && a.item.h > 0 ? a.item.h : 0;
  const bH = Number.isFinite(b.item.h) && b.item.h > 0 ? b.item.h : 0;
  if (Math.min(a.base + aH, b.base + bH) - Math.max(a.base, b.base) <= EPS) return false;
  return overlaps(a.rect, b.rect);
}

export function indexHasCollision(candidate, index) {
  if (!validRect(candidate)) return false;
  const support = furnitureSupport(candidate, index.surfaces);
  const entry = { item: candidate, rect: corners(candidate.x, candidate.z, candidate.w, candidate.d, candidate.rot),
    base: support?.h ?? 0, supportId: support?.id ?? null };
  return index.entries.some(other => entryOverlap(entry, other));
}
export function fitsFloorPlan(item,plan, pieces) {
  if (!['x','z','w','d','h','rot'].every(key=>Number.isFinite(item[key]))
    || item.w<=0 || item.d<=0 || item.h<=0) return false;
  const rect=corners(item.x,item.z,item.w,item.d,item.rot);
  const drawing=rect.map(([x,z])=>[x+plan.w/2,z+plan.d/2]);
  // 複数の床をまたぐ配置は、各床の境界が確定するまでは受け入れない。
  if (!plan.floors.some(floor=>polygonContained(drawing,floor.points))) return false;
  return !(pieces ?? plan.walls.flatMap(wall=>wallPieces(wall,plan))).some(piece=>
    piece.position[1]-piece.size[1]/2 < item.h-EPS
    && overlaps(rect,corners(piece.position[0],piece.position[2],piece.size[0],piece.size[2],piece.rotation)));
}

// 追加時だけ空き位置を探す。移動・回転時に別の部屋へ飛ばす補正には使わない。
export function findFurniturePosition(item,plan,occupied=[]) {
  const pieces=plan.walls.flatMap(wall=>wallPieces(wall,plan));
  const index=furnitureCollisionIndex(occupied);
  if (fitsFloorPlan(item,plan,pieces) && !indexHasCollision(item,index)) return item;
  const step=Math.max(.1,Math.max(plan.w,plan.d)/100);
  for (let z=-plan.d/2+item.d/2;z<=plan.d/2-item.d/2;z+=step) {
    for (let x=-plan.w/2+item.w/2;x<=plan.w/2-item.w/2;x+=step) {
      const candidate={...item,x,z};
      if (fitsFloorPlan(candidate,plan,pieces) && !indexHasCollision(candidate,index)) return candidate;
    }
  }
  return null;
}

// ドラッグだけで使う接触補正。壁に向かう成分を除き、壁沿いの移動を残す。
// 要求位置が壁の向こうで有効なら、呼び出し側でその位置をそのまま採用する。
export function slideFurnitureAlongWalls(item, previous, plan) {
  const pieces = plan.walls.flatMap(wall => wallPieces(wall, plan));
  const maxCorrection = Math.hypot(item.x - previous.x, item.z - previous.z);
  let candidate = item;
  for (let iteration = 0; iteration < 4; iteration++) {
    const rect = corners(candidate.x, candidate.z, candidate.w, candidate.d, candidate.rot);
    const piece = pieces.find(value => value.position[1] - value.size[1] / 2 < item.h - EPS
      && overlaps(rect, corners(value.position[0], value.position[2], value.size[0], value.size[2], value.rotation)));
    if (!piece) return fitsFloorPlan(candidate, plan, pieces) ? candidate : null;
    const c = Math.cos(piece.rotation), s = Math.sin(piece.rotation);
    const corrections = [[c, -s, piece.size[0] / 2], [s, c, piece.size[2] / 2]].map(([nx, nz, half]) => {
      const before = (previous.x - piece.position[0]) * nx + (previous.z - piece.position[2]) * nz;
      const extent = item.w / 2 * Math.abs(Math.cos(item.rot) * nx - Math.sin(item.rot) * nz)
        + item.d / 2 * Math.abs(Math.sin(item.rot) * nx + Math.cos(item.rot) * nz);
      const distance = (candidate.x - piece.position[0]) * nx + (candidate.z - piece.position[2]) * nz;
      const offset = (before < 0 ? -1 : 1) * (half + extent + EPS) - distance;
      return { x: candidate.x + nx * offset, z: candidate.z + nz * offset, distance: Math.abs(offset) };
    }).sort((a, b) => a.distance - b.distance);
    const correction = corrections[0];
    candidate = { ...candidate, x: correction.x, z: correction.z };
    if (Math.hypot(candidate.x - item.x, candidate.z - item.z) > maxCorrection + EPS * 4) return null;
  }
  return fitsFloorPlan(candidate, plan, pieces) ? candidate : null;
}
