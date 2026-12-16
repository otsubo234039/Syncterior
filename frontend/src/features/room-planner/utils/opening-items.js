import { wallLength } from './floor-plan.js';
import { catalog } from '../data/catalog.js';

// 図面の壁の開口（扉・窓）を家具アイテム相当の姿勢へ変換する。
// 開口データが正本で、ここでは配置中一覧・3D表示・選択用の参照アイテムを
// 導出するだけ。items[]には含めず、保存・共有・干渉判定の対象にもしない。
export function openingFurnitureItems(plan) {
  if (!plan?.walls) return [];
  const TWO_PI = Math.PI * 2;
  const defaultDoorColor = catalog.find(entry => entry.type === 'door')?.color ?? '#7a5c3d';
  const defaultGlassColor = catalog.find(entry => entry.type === 'glassdoor')?.color ?? '#cfd6da';
  const items = [];
  for (const wall of plan.walls) {
    const length = wallLength(wall);
    if (!Number.isFinite(length) || length <= 0) continue;
    const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1];
    const rot = ((Math.atan2(-dz, dx) % TWO_PI) + TWO_PI) % TWO_PI;
    const ux = dx / length, uz = dz / length;
    for (const opening of wall.openings ?? []) {
      const along = opening.offset + opening.width / 2;
      const isDoor = ['door', 'entrance'].includes(opening.kind);
      const isGlass = opening.kind === 'glassdoor';
      items.push({
        id: `opening:${opening.id}`,
        opening: true,
        openingId: opening.id,
        wallId: wall.id,
        type: isGlass ? 'glassdoor' : isDoor ? 'door' : 'window',
        name: opening.kind === 'entrance' ? '玄関扉' : opening.kind === 'glassdoor' ? 'ガラス引き戸' : (opening.kind === 'door' ? '扉' : '窓'),
        x: wall.start[0] + ux * along - plan.w / 2,
        z: wall.start[1] + uz * along - plan.d / 2,
        rot,
        w: opening.width,
        d: plan.wallThickness * (wall.thicknessRatio ?? 1),
        h: opening.height,
        mountY: opening.bottom + opening.height / 2,
        open: opening.open === true,
        entrance: opening.kind === 'entrance',
        wallMount: true,
        color: isGlass ? (opening.color ?? defaultGlassColor) : isDoor ? (opening.color ?? defaultDoorColor) : '#e6ddc8',
      });
    }
  }
  return items;
}

// 開口アイテムの編集値（幅・高さ・中心高さ）を図面の開口パッチへ変換する。
// 壁の方向と壁に沿った位置（左端）は変えず、幅の変更は右端側へ伸縮させる。
// 扉は床からの開口が必須なので bottom=0 に固定する。
export function openingPatchFromItem(item, plan) {
  const wall = plan?.walls?.find(value => value.id === item.wallId);
  const opening = wall?.openings?.find(value => value.id === item.openingId);
  if (!wall || !opening) return null;
  if (!Number.isFinite(item.w) || !Number.isFinite(item.h)) return null;
  const bottom = ['door', 'entrance', 'glassdoor'].includes(opening.kind) ? 0 : (item.mountY ?? item.h / 2) - item.h / 2;
  return { wallId: wall.id, openingId: opening.id,
    offset: opening.offset, width: item.w, bottom, height: item.h };
}
