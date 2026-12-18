import { plans } from '../data/plans.js';
import { isRoomLayout, isRoomMemo } from './room-state.js';
import { constrainFurnitureToRoom } from './furniture-bounds.js';
import { CUSTOM_PLAN_KEY } from './floor-plan.js';
import { isDrawingId } from './drawing-document.js';
import { isSurfaceSettings, migrateSurfaceSettings } from '../data/surfaces.js';
import { MODEL_FIELDS, localRoomVersion } from './imported-furniture.js';
import { drawingImageDocument, isDrawingImage, MAX_DRAWING_DOCUMENT_LENGTH } from './drawing-image.js';

export const LOCAL_ROOM_KEY = 'syncterior.personal-room';
const MAX_LENGTH = MAX_DRAWING_DOCUMENT_LENGTH;
const ITEM_FIELDS = ['id', 'type', 'name', 'w', 'd', 'h', 'color', 'x', 'z', 'rot', 'flat', 'wallMount', 'mountY', 'wallBacked', 'wallId', 'surface', 'tabletop', 'variant', 'shelfLevel', 'open'];

function validLayout(room) {
  return isRoomLayout(room) && Object.keys(room).every(key =>
    (room.planKey === CUSTOM_PLAN_KEY ? ['planKey', 'items', 'customPlan', 'memo'] : ['planKey', 'items', 'memo']).includes(key))
    && (room.memo === undefined || isRoomMemo(room.memo))
    && room.items.every(item => {
      if (!Object.keys(item).every(key => ITEM_FIELDS.includes(key) || (item.type === 'model' && MODEL_FIELDS.includes(key)))) return false;
      // 壁家具は壁側の整合性を isRoomLayout が検証済み。家具の外形クランプは適用しない。
      if (item.wallBacked === true) return true;
      const bounded = constrainFurnitureToRoom(item, room.planKey === CUSTOM_PLAN_KEY ? room.customPlan : plans[room.planKey]);
      return bounded && Math.abs(bounded.x - item.x) <= 1e-9 && Math.abs(bounded.z - item.z) <= 1e-9;
    });
}

export function createLocalRoomStorage(getStorage = () => globalThis.localStorage) {
  return {
    load() {
      try {
        const raw = getStorage().getItem(LOCAL_ROOM_KEY);
        if (raw === null) return { room: null, error: '' };
        if (raw.length > MAX_LENGTH) throw new Error('Invalid size');
        return { ...parseRoomDocument(JSON.parse(raw)), error: '' };
      } catch {
        return { room: null, error: '保存した個人配置を読み込めませんでした。初期配置で編集を続けられます。' };
      }
    },
    save(room, drawingId, surfaces, image) {
      try {
        const raw = JSON.stringify(createRoomDocument(room, drawingId, surfaces, image));
        if (raw.length > MAX_LENGTH) throw new Error('Invalid size');
        getStorage().setItem(LOCAL_ROOM_KEY, raw);
        return { error: '' };
      } catch {
        return { error: '個人配置を保存できませんでした。この画面では編集を続けられます。' };
      }
    },
    clear() {
      try {
        getStorage().removeItem(LOCAL_ROOM_KEY);
        return { error: '' };
      } catch {
        return { error: '保存した個人配置を消去できませんでした。この画面の配置は残っています。' };
      }
    },
  };
}

// 自動保存と名前付き保存で同じ検証・フィールド選別を使う。
export function parseRoomDocument(value) {
  if (!value || JSON.stringify(value).length > MAX_LENGTH || !validLayout(value.room)
    || value.version !== localRoomVersion(value.room)
    || JSON.stringify(value.room).length > 1_000_000
    || !Object.keys(value).every(key => ['version', 'room', 'drawingId', 'surfaces', 'image'].includes(key))
    || (value.image !== undefined && (value.room.planKey !== CUSTOM_PLAN_KEY || !isDrawingImage(value.image)))
    || (value.surfaces !== undefined && !isSurfaceSettings(migrateSurfaceSettings(value.surfaces)))
    || (value.drawingId !== undefined && (value.room.planKey !== CUSTOM_PLAN_KEY || !isDrawingId(value.drawingId)))) {
    throw new Error('配置データが正しくありません。');
  }
  return { room: value.room, ...(value.drawingId !== undefined ? { drawingId: value.drawingId } : {}),
    ...(value.image !== undefined ? { image: value.image } : {}),
    ...(value.surfaces !== undefined ? { surfaces: migrateSurfaceSettings(value.surfaces) } : {}) };
}

export function createRoomDocument(room, drawingId, surfaces, image) {
  if (drawingId !== undefined && !isDrawingId(drawingId)) throw new Error('Invalid drawing ID');
  const layout = { planKey: room.planKey, items: room.items.map(item =>
    Object.fromEntries([...ITEM_FIELDS, ...(item.type === 'model' ? MODEL_FIELDS : [])].map(key => [key, item[key]]))),
    ...(room.memo !== undefined ? { memo: room.memo } : {}),
    ...(room.planKey === CUSTOM_PLAN_KEY ? { customPlan: room.customPlan } : {}) };
  const document = { version: localRoomVersion(layout), room: layout,
    ...(room.planKey === CUSTOM_PLAN_KEY && image ? { image: drawingImageDocument(image) } : {}),
    ...(room.planKey === CUSTOM_PLAN_KEY && drawingId !== undefined ? { drawingId } : {}),
    ...(surfaces !== undefined ? { surfaces: migrateSurfaceSettings(surfaces) } : {}) };
  parseRoomDocument(document);
  return structuredClone(document);
}
