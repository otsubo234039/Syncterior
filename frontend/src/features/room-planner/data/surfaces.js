import { isTextureLibrary, isTextureId } from '../utils/surface-texture.js';
const concreteSurface = { name: 'コンクリート', image: '/textures/concrete-surface.jpg', color: '#c9c8c4' };

export const surfacePresets = {
  floor: {
    wood: { name: 'ライトウッド', color: '#d5c19c' },
    oak: { name: 'ホワイトウッド', image: '/textures/light-oak-floor.jpg', color: '#d8cfbd' },
    natural: { name: 'ナチュラルウッド', image: '/textures/natural-wood-floor.jpg', color: '#cba66f', rotation: Math.PI / 2 },
    dark: { name: 'ダークウッド', image: '/textures/dark-wood-floor.png', color: '#51301d' },
    tatami: { name: '畳', image: '/textures/tatami-floor.png', color: '#c7b56e' },
    whiteTile: { name: '白タイル', image: '/textures/white-tile-floor.jpg', color: '#e8e7e3' },
    concrete: concreteSurface,
    stone: { name: 'ストーン', color: '#aeb2aa' },
    carpet: { name: 'カーペット', image: '/textures/beige-carpet-floor.jpg', color: '#c4b99e' },
  },
  wall: {
    white: { name: 'ホワイト', image: '/textures/wall-white.png', color: '#f7f4ed' },
    beige: { name: 'ベージュ', image: '/textures/wall-beige.png', color: '#ddd3bd' },
    gray: { name: 'グレー', image: '/textures/wall-gray.png', color: '#c7c7c7' },
    whiteWood: { name: 'ホワイトウッド', image: '/textures/wall-white-wood.png', color: '#eee5d3' },
    naturalWood: { name: 'ナチュラルウッド', image: '/textures/wall-natural-wood.png', color: '#d8b27b' },
    darkWood: { name: 'ダークウッド', image: '/textures/wall-dark-wood.png', color: '#4b3025' },
    concrete: concreteSurface,
  },
};

export const wallModes = { solid: '通常', ghost: '半透明', hidden: '透明' };

export const defaultSurfaces = { floor: 'natural', wall: 'white', wallMode: 'ghost' };

// 部屋ごとの床に選べる素材。削除済みの床材（wood / stone）は新規に選べない。
export const selectableFloorPresets = Object.keys(surfacePresets.floor).filter(key => key !== 'wood' && key !== 'stone');

const ROOM_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const MAX_ROOM_SURFACES = 100;
const ROOM_SURFACE_KINDS = ['floor', 'wall'];

// 1部屋分の上書き設定。floor / wall のどちらか、または両方を持てる。
function isRoomSurface(value, textures) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length >= 1 && keys.every(key => ROOM_SURFACE_KINDS.includes(key))
    && (value.floor === undefined || (selectableFloorPresets.includes(value.floor) || hasTexture(textures, value.floor)))
    && (value.wall === undefined || (Object.hasOwn(surfacePresets.wall, value.wall) || hasTexture(textures, value.wall)));
}

// rooms は図面モードで名前を付けた部屋のID（annotations.rooms[].id）をキーにした、部屋ごとの上書き設定。
function isRoomSurfaces(rooms, textures) {
  if (!rooms || typeof rooms !== 'object' || Array.isArray(rooms)) return false;
  const entries = Object.entries(rooms);
  return entries.length >= 1 && entries.length <= MAX_ROOM_SURFACES
    && entries.every(([id, value]) => ROOM_ID.test(id) && isRoomSurface(value, textures));
}

export function isSurfaceSettings(value) {
  return Boolean(value
    && (Object.hasOwn(surfacePresets.floor, value.floor) || hasTexture(value.textures, value.floor))
    && (Object.hasOwn(surfacePresets.wall, value.wall) || hasTexture(value.textures, value.wall))
    && Object.hasOwn(wallModes, value.wallMode)
    && Object.keys(value).every(key => ['floor', 'wall', 'wallMode', 'rooms', 'textures'].includes(key))
    && (value.textures === undefined || isTextureLibrary(value.textures))
    && (value.rooms === undefined || isRoomSurfaces(value.rooms, value.textures)));
}

// 部屋ごとの床テクスチャ。未設定なら undefined を返し、呼び出し側は全体の設定を使う。
export function roomFloorPreset(surfaces, roomId) {
  const rooms = surfaces?.rooms;
  if (!rooms || !Object.hasOwn(rooms, roomId)) return undefined;
  const preset = rooms[roomId]?.floor;
  return selectableFloorPresets.includes(preset) || hasTexture(surfaces.textures, preset) ? preset : undefined;
}

// 部屋ごとの壁テクスチャ。未設定なら undefined を返し、呼び出し側は全体の設定を使う。
export function roomWallPreset(surfaces, roomId) {
  const rooms = surfaces?.rooms;
  if (!rooms || !Object.hasOwn(rooms, roomId)) return undefined;
  const preset = rooms[roomId]?.wall;
  return Object.hasOwn(surfacePresets.wall, preset) || hasTexture(surfaces.textures, preset) ? preset : undefined;
}

// 部屋の床または壁のテクスチャを変えた新しい設定を返す（元の設定は変更しない）。
// kind は 'floor' か 'wall'。preset が空なら「全体と同じ」に戻す。
// roomIds にない部屋の設定は取り除く。
export function withRoomSurface(surfaces, roomId, kind, preset, roomIds = [roomId]) {
  const valid = new Set(roomIds);
  const entries = Object.entries(surfaces.rooms ?? {}).filter(([id]) => id !== roomId && valid.has(id));
  const current = { ...(surfaces.rooms?.[roomId] ?? {}) };
  if (preset) current[kind] = preset; else delete current[kind];
  if (Object.keys(current).length) entries.push([roomId, current]);
  const { rooms: previous, ...rest } = surfaces;
  return entries.length ? { ...rest, rooms: Object.fromEntries(entries) } : rest;
}

// 既存の呼び出し側との互換用。
export const withRoomFloor = (surfaces, roomId, preset, roomIds) =>
  withRoomSurface(surfaces, roomId, 'floor', preset, roomIds);

export function migrateSurfaceSettings(value) {
  const legacyFloorPresets = { wood: 'natural', stone: 'concrete' };
  const legacyWallPresets = { sage: 'gray' };
  return {
    ...value,
    floor: legacyFloorPresets[value.floor] ?? value.floor,
    wall: legacyWallPresets[value.wall] ?? value.wall,
    wallMode: Object.hasOwn(wallModes, value.wallMode) ? value.wallMode : 'ghost',
  };
}

export function hasTexture(textures, id) {
  return isTextureId(id) && Boolean(textures && Object.hasOwn(textures, id));
}

export function surfaceOptions(kind, surfaces) {
  return [...Object.entries(surfacePresets[kind]).filter(([id]) => kind !== 'floor' || selectableFloorPresets.includes(id))
    .map(([id, entry]) => ({ id, name: entry.name })),
    ...Object.entries(surfaces?.textures ?? {}).map(([id, entry]) => ({ id, name: entry.name }))];
}
