import { createRoomDocument, parseRoomDocument } from './local-room-storage.js';

export const SAVED_LAYOUTS_KEY = 'syncterior.saved-layouts';
export const MAX_SAVED_LAYOUTS = 50;

/**
 * @typedef {ReturnType<typeof createRoomDocument>} RoomDocument
 * @typedef {{id: string, name: string, createdAt: string, document: RoomDocument}} SavedLayout
 * @typedef {Object} LayoutRepository
 * @property {string} label
 * @property {(options: {signal: AbortSignal}) => Promise<SavedLayout[]>} list
 * @property {(id: string, options: {signal: AbortSignal}) => Promise<SavedLayout>} get
 * @property {(input: {name: string, document: RoomDocument}, options: {signal: AbortSignal}) => Promise<SavedLayout>} create
 */

export function layoutName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) {
    throw new Error('配置の名前を1〜80文字で入力してください。');
  }
  return value.trim();
}

export function validateSavedLayout(value) {
  if (!value || typeof value.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value.id)
    || layoutName(value.name) !== value.name || typeof value.createdAt !== 'string'
    || !Number.isFinite(Date.parse(value.createdAt))
    || new Date(value.createdAt).toISOString() !== value.createdAt) {
    throw new Error('保存された配置の情報が正しくありません。');
  }
  const { room, drawingId, surfaces, image } = parseRoomDocument(value.document);
  return { id: value.id, name: value.name, createdAt: value.createdAt,
    document: createRoomDocument(room, drawingId, surfaces, image) };
}

// DB接続時も同じ非同期契約を実装する。UIからlocalStorageやHTTPを直接参照しない。
// list({signal}) -> SavedLayout[], get(id,{signal}) -> SavedLayout,
// create({name,document},{signal}) -> SavedLayout。詳細はdocs/saved-layouts-api.md。
/** @returns {LayoutRepository} */
export function createBrowserLayoutRepository(getStorage = () => globalThis.localStorage) {
  function read() {
    const raw = getStorage().getItem(SAVED_LAYOUTS_KEY);
    if (raw === null) return [];
    if (raw.length > 10_000_000) throw new Error('保存した配置の容量が上限を超えています。');
    let value;
    try { value = JSON.parse(raw); } catch { throw new Error('保存した配置の一覧を読み込めませんでした。'); }
    if (value?.version !== 1 || !Array.isArray(value.layouts) || value.layouts.length > MAX_SAVED_LAYOUTS) {
      throw new Error('保存した配置の一覧が正しくありません。');
    }
    const layouts = value.layouts.map(validateSavedLayout);
    if (new Set(layouts.map(layout => layout.id)).size !== layouts.length) throw new Error('配置IDが重複しています。');
    return layouts;
  }
  return {
    label: 'このブラウザ',
    async list({ signal } = {}) {
      signal?.throwIfAborted();
      return read().reverse();
    },
    async get(id, { signal } = {}) {
      signal?.throwIfAborted();
      const record = read().find(layout => layout.id === id);
      if (!record) throw new Error('保存した配置が見つかりません。一覧を開き直してください。');
      return record;
    },
    async create({ name, document }, { signal } = {}) {
      signal?.throwIfAborted();
      const record = validateSavedLayout({ id: crypto.randomUUID(), name: layoutName(name),
        createdAt: new Date().toISOString(), document });
      const layouts = read();
      if (layouts.length >= MAX_SAVED_LAYOUTS) throw new Error('保存できる配置は50件までです。');
      const raw = JSON.stringify({ version: 1, layouts: [...layouts, record] });
      if (raw.length > 10_000_000) throw new Error('保存した配置の容量が上限を超えています。');
      signal?.throwIfAborted();
      getStorage().setItem(SAVED_LAYOUTS_KEY, raw);
      return structuredClone(record);
    },
  };
}
