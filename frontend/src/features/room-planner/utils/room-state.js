import { plans } from '../data/plans.js';
import { constrainFurnitureToRoom } from './furniture-bounds.js';
import { CUSTOM_PLAN_KEY, isFloorPlan } from './floor-plan.js';
import { hasImportedFurniture, isModelReference, modelDimensionsValid } from './imported-furniture.js';
import { furnitureRectanglesOverlap, hasFurnitureFlag, snapFurnitureToSurface, surfaceItems } from './floor-plan-furniture.js';
import { buildWallItem, isWallBackedItem, syncWallItems, wallItemConsistent, wallItemUpdate } from './wall-items.js';
import { findWallMountPosition, rotateWallMountPose } from './wall-mount.js';

const WALL_ITEM_TYPES = ['partition', 'doorwall'];
export const MAX_ROOM_MEMO_LENGTH = 2000;

export function isRoomMemo(value) {
  return typeof value === 'string' && value.length <= MAX_ROOM_MEMO_LENGTH;
}

export function applyRoomOperation(room, operation) {
  switch (operation.type) {
    case 'change-plan': {
      if (operation.planKey === CUSTOM_PLAN_KEY
        ? !isFloorPlan(operation.customPlan) || !Array.isArray(operation.items)
        : !Object.hasOwn(plans, operation.planKey)) return room;
      const items = operation.planKey === CUSTOM_PLAN_KEY
        ? syncWallItems(operation.items, operation.customPlan) : operation.items;
      if (operation.planKey === CUSTOM_PLAN_KEY && !isRoomLayout({ planKey: operation.planKey, customPlan: operation.customPlan, items })) return room;
      const { customPlan, ...previous } = room;
      return { ...previous, planKey: operation.planKey, items,
        ...(isRoomMemo(operation.memo) ? { memo: operation.memo } : {}),
        ...(operation.planKey === CUSTOM_PLAN_KEY ? { customPlan: operation.customPlan } : {}) };
    }
    case 'set-memo':
      return isRoomMemo(operation.memo) ? { ...room, memo: operation.memo } : room;
    case 'add':
      if (isWallBackedItem(operation.item)) {
        if (room.planKey !== CUSTOM_PLAN_KEY) return room;
        const built = buildWallItem(operation.item, room.customPlan);
        if (!built) return room;
        const customPlan = { ...room.customPlan, walls: [...room.customPlan.walls, built.wall] };
        if (!isRoomLayout({ ...room, customPlan, items: [...room.items, built.item] })) return room;
        return room.items.some(item => item.id === built.item.id)
          ? room : { ...room, customPlan, items: [...room.items, built.item] };
      }
      if (room.planKey === CUSTOM_PLAN_KEY && !isRoomLayout({ ...room, items: [...room.items, operation.item] })) return room;
      if (room.items.some(item => furnitureRectanglesOverlap(item, operation.item, [...room.items, operation.item]))) return room;
      if (!isRoomLayout({ ...room, items: [...room.items, operation.item] })) return room;
      return room.items.some(item => item.id === operation.item.id)
        ? room : { ...room, items: [...room.items, operation.item] };
    case 'remove': {
      const removed = room.items.find(item => item.id === operation.id);
      const items = room.items.filter(item => item.id !== operation.id);
      if (removed && isWallBackedItem(removed) && room.customPlan) {
        return { ...room, customPlan: { ...room.customPlan,
          walls: room.customPlan.walls.filter(wall => wall.id !== removed.wallId) }, items };
      }
      // 天板を消すと上の家具が床へ戻るため、残った配置が干渉しないか確認する。
      if (removed?.surface === true && items.some((item, index) => items.slice(index + 1)
        .some(other => (isWallBackedItem(item) && isWallBackedItem(other))
          || furnitureRectanglesOverlap(item, other, items)))) return room;
      return { ...room, items };
    }
    case 'update':
    case 'rotate': {
      // 色・種類だけの変更は配置に影響しない。卓上家具のスナップ再評価で
      // 衝突扱いになり色変更が拒否されるのを防ぐため、そのまま適用する。
      if (operation.type === 'update') {
        const patch = operation.patch ?? {};
        if (Object.keys(patch).length > 0
          && Object.keys(patch).every(key => key === 'color' || key === 'variant')
          && room.items.some(item => item.id === operation.id)) {
          return { ...room, items: room.items.map(item =>
            item.id === operation.id ? { ...item, ...patch } : item) };
        }
      }
      const wallUpdates = new Map();
      const layoutPlan = room.planKey === CUSTOM_PLAN_KEY ? room.customPlan : plans[room.planKey];
      const items = room.items.map(item => {
        if (item.id !== operation.id) return item;
        const next = operation.type === 'rotate'
          ? { ...item, rot: (item.rot + Math.PI / 2) % (Math.PI * 2) }
          : { ...item, ...operation.patch };
        if (operation.type === 'update' && operation.patch
          && ['w', 'd', 'h'].some(key => Object.hasOwn(operation.patch, key))
          && !modelDimensionsValid(next)) return item;
        if (item.wallMount === true) {
          // 窓・額縁・コンセントは常に壁へ付ける。移動は最寄りの壁への吸着、回転は次の壁への付け替え。
          const pose = operation.type === 'rotate'
            ? rotateWallMountPose(item, layoutPlan)
            : findWallMountPosition(next, layoutPlan);
          return pose ? { ...next, ...pose } : item;
        }
        if (isWallBackedItem(item)) {
          const next = { ...(operation.type === 'rotate'
            ? { ...item, rot: (item.rot + Math.PI / 2) % (Math.PI * 2) }
            : { ...item, ...operation.patch }), wallId: item.wallId, wallBacked: item.wallBacked, type: item.type };
          const synced = wallItemUpdate(next, room.customPlan);
          if (!synced || room.items.some(other => other.id !== item.id && !isWallBackedItem(other)
            && furnitureRectanglesOverlap(synced.item, other, room.items))) return item;
          wallUpdates.set(synced.wall.id, synced.wall);
          return synced.item;
        }
        const slide = room.planKey === CUSTOM_PLAN_KEY && operation.type === 'update'
          && operation.slideAlongWalls === true && Object.keys(operation.patch).every(key => ['x', 'z'].includes(key));
        const bounded = constrainFurnitureToRoom(next, layoutPlan, slide ? item : undefined) ?? item;
        // 卓上家具は天板の上へスナップする。部分的に重なる位置で床扱いの衝突を
        // 起こさず、外形全体が収まる最寄りの天板上の位置へ補正する。
        const snapped = bounded !== item && hasFurnitureFlag(item, 'tabletop')
          ? snapFurnitureToSurface(bounded, surfaceItems(room.items)) ?? bounded : bounded;
        const context = room.items.map(entry => entry.id === item.id ? snapped : entry);
        return context.some(other => other.id !== item.id && furnitureRectanglesOverlap(snapped, other, context)) ? item : snapped;
      });
      // 天板（surface）を動かすと天板の上の家具が床へ戻り、互いの干渉が変わりうる。
      // その場合だけ全ペアを再検証し、干渉が生じる移動・回転は操作ごと拒否する。
      if (room.items.some(entry => entry.id === operation.id && entry.surface === true)
        && items.some((item, index) => items.slice(index + 1).some(other =>
          (isWallBackedItem(item) && isWallBackedItem(other)) || furnitureRectanglesOverlap(item, other, items)))) {
        return room;
      }
      if (!wallUpdates.size) return { ...room, items };
      const customPlan = { ...room.customPlan,
        walls: room.customPlan.walls.map(wall => wallUpdates.get(wall.id) ?? wall) };
      return { ...room, customPlan, items };
    }
    default:
      return room;
  }
}

export function projectRoom(snapshot, pending) {
  return pending.reduce((room, command) => (
    command.planVersion === snapshot.planVersion
      ? applyRoomOperation(room, command.operation) : room
  ), snapshot);
}

export function isRoomLayout(value) {
  const layoutValid = Boolean(value && (value.memo === undefined || isRoomMemo(value.memo))
    && (Object.hasOwn(plans, value.planKey)
    || (value.planKey === CUSTOM_PLAN_KEY && isFloorPlan(value.customPlan)))
    && Array.isArray(value.items) && value.items.length <= 200
    && new Set(value.items.map(item => item?.id)).size === value.items.length
    && value.items.every(item => item
      && typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id)
      && (['sofa', 'bed', 'table', 'desk', 'chair', 'tv', 'fridge', 'lamp',
        'rug', 'carpet', 'window', 'frame', 'plant', 'tablelamp', 'washing',
        'tvstand',
        'aircon', 'vacuum', 'fan', 'humidifier', 'microwave', 'speaker',
        'books', 'clock', 'monitor', 'laptop', 'desktop', 'keyboard',
        'shelf', 'door', 'glassdoor',
        'floor', 'hallfloor', 'outlet'].includes(item.type)
        ? !['assetId', 'modelUp', 'modelFront'].some(key => Object.hasOwn(item, key))
          && item.wallBacked !== true && item.wallId === undefined
        : WALL_ITEM_TYPES.includes(item.type)
          ? item.wallBacked === true && wallItemConsistent(item, value.customPlan)
          : item.type === 'model' && isModelReference(item) && modelDimensionsValid(item))
      && typeof item.name === 'string' && item.name.length <= 80
      && ['w', 'd', 'h', 'x', 'z', 'rot'].every(key => Number.isFinite(item[key]) && Math.abs(item[key]) < 10000)
      && item.w > 0 && item.d > 0 && item.h > 0
      && typeof item.color === 'string' && /^#[\da-f]{6}$/i.test(item.color)
      && (item.mountY === undefined || (Number.isFinite(item.mountY) && item.mountY > 0 && item.mountY < 100))
      && (item.shelfLevel === undefined || (Number.isInteger(item.shelfLevel) && item.shelfLevel >= -1 && item.shelfLevel <= 20))
      && (value.planKey !== CUSTOM_PLAN_KEY || isWallBackedItem(item) || (() => {
        const bounded = constrainFurnitureToRoom(item, value.customPlan);
        return bounded && Math.abs(bounded.x-item.x)<1e-9 && Math.abs(bounded.z-item.z)<1e-9;
      })())));
  if (!layoutValid) return false;
  return value.items.every((item, index) =>
    value.items.slice(index + 1).every(other =>
      // 壁家具どうしはT字・コーナーで接してよい。交差は配置時の壁判定が防ぐ。
      (isWallBackedItem(item) && isWallBackedItem(other)) || !furnitureRectanglesOverlap(item, other, value.items)));
}

export function isRoomSnapshot(value) {
  return Boolean(isRoomLayout(value) && !hasImportedFurniture(value) && value.planKey !== CUSTOM_PLAN_KEY && /^[a-zA-Z0-9_-]{32}$/.test(value.id)
    && Number.isSafeInteger(value.revision) && value.revision >= 0
    && Number.isSafeInteger(value.planVersion) && value.planVersion >= 0
    && Array.isArray(value.appliedOperationIds)
    && value.appliedOperationIds.every(id => typeof id === 'string'));
}
