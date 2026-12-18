import { plans } from '../data/plans.js';
import { CUSTOM_PLAN_KEY } from './floor-plan.js';
import { findFurniturePosition } from './floor-plan-furniture.js';
import { findFurniturePositionInRoom } from './furniture-bounds.js';
import { uid } from './furniture.js';
import { isRoomLayout } from './room-state.js';
import { buildWallItem, findWallItemPosition } from './wall-items.js';
import { findWallMountPosition } from './wall-mount.js';

// 確定前に配置を検証し、通常家具は既存のadd契約で共有へ送る。
export function duplicateFurnitureOperation(room, sourceId, makeId = uid) {
  const source = room.items.find(item => item.id === sourceId);
  if (!source || room.items.length >= 200) return null;
  const id = makeId();
  if (!/^[a-zA-Z0-9_-]{1,60}$/.test(id) || room.items.some(item => item.id === id)) return null;
  const initial = { ...structuredClone(source), id,
    x: source.x + Math.cos(source.rot) * (source.w + .1),
    z: source.z - Math.sin(source.rot) * (source.w + .1) };
  delete initial.wallId;
  const plan = room.customPlan ?? plans[room.planKey];
  if (!plan) return null;

  if (source.wallBacked) {
    if (room.planKey !== CUSTOM_PLAN_KEY) return null;
    const originalWall = plan.walls.find(wall => wall.id === source.wallId);
    if (!originalWall) return null;
    const pose = findWallItemPosition(initial, plan, room.items, [source.rot]);
    const built = pose && buildWallItem({ ...initial, ...pose }, plan);
    if (!built) return null;
    // 開口の編集内容・壁厚も独立した壁として引き継ぐ。
    const wall = { ...structuredClone(originalWall), ...built.wall,
      openings: originalWall.openings.map((opening, index) => ({ ...opening, id: `opening-${id}-${index}` })),
      ...(originalWall.thicknessRatio !== undefined ? { thicknessRatio: originalWall.thicknessRatio } : {}) };
    const customPlan = { ...plan, walls: [...plan.walls, wall] };
    const items = [...room.items, { ...built.item, d: source.d, rot: source.rot }];
    return isRoomLayout({ ...room, customPlan, items })
      ? { type: 'change-plan', planKey: CUSTOM_PLAN_KEY, customPlan, items } : null;
  }

  const item = source.wallMount
    ? (() => {
      const pose = findWallMountPosition(initial, plan, candidate =>
        Math.abs(Math.sin((candidate.rot - source.rot) / 2)) < 1e-8
        && Math.hypot(candidate.x - source.x, candidate.z - source.z) > 1e-8);
      return pose ? { ...initial, ...pose, rot: source.rot } : null;
    })()
    : room.customPlan ? findFurniturePosition(initial, plan, room.items)
      : findFurniturePositionInRoom(initial, plan, room.items);
  return item && isRoomLayout({ ...room, items: [...room.items, item] })
    ? { type: 'add', item } : null;
}
