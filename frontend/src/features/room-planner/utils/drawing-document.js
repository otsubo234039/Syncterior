import { isFloorPlan } from './floor-plan.js';
import { drawingImageDocument, isDrawingImage, MAX_DRAWING_DOCUMENT_LENGTH } from './drawing-image.js';

export const DRAWING_KEY = 'syncterior.drawing';
export const MAX_DRAWING_FILE_SIZE = MAX_DRAWING_DOCUMENT_LENGTH;
const MAX_LENGTH = MAX_DRAWING_DOCUMENT_LENGTH;
export const isDrawingId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
export const newDrawingId = () => globalThis.crypto.randomUUID();

// IDのない従来の個人配置から図面を開く際の移行用ID。新規の図面にはUUIDを発行する。
export function legacyDrawingId(plan) {
  const raw = JSON.stringify(plan);
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619);
  return `legacy-${(hash >>> 0).toString(16)}-${raw.length}`;
}

export function newDrawing({ name = '新しい図面', w = 8, d = 6, h = 2.5 } = {}) {
  const plan = { version: 1, name, w, d, h, wallThickness: .12,
    floors: [{ id: 'floor', kind: 'room', points: [[0, 0], [w, 0], [w, d], [0, d]] }], walls: [] };
  return isFloorPlan(plan) ? plan : null;
}

// 実寸形状と下絵を別フィールドで保存し、表示状態・解析用データを含めない。
export function encodeDrawing(plan, drawingId, image) {
  if (!isFloorPlan(plan)) throw new Error('不正な図面です。');
  if (drawingId !== undefined && !isDrawingId(drawingId)) throw new Error('不正な図面です。');
  if (JSON.stringify(plan).length > 1_000_000) throw new Error('図面データが大きすぎます。');
  const raw = JSON.stringify({ version: 1, plan, ...(drawingId !== undefined ? { drawingId } : {}),
    ...(image ? { image: drawingImageDocument(image) } : {}) });
  if (raw.length > MAX_LENGTH) throw new Error('図面データが大きすぎます。');
  return raw;
}

export function decodeDrawingDocument(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_LENGTH) throw new Error('図面データが大きすぎます。');
  let value;
  try { value = JSON.parse(raw); }
  catch { throw new Error('図面ファイルを読み込めません。正しいJSONファイルを選択してください。'); }
  if (!value || value.version !== 1 || Object.keys(value).some(key => !['version', 'plan', 'drawingId', 'image'].includes(key)) || !isFloorPlan(value.plan)
    || JSON.stringify(value.plan).length > 1_000_000 || (value.image !== undefined && !isDrawingImage(value.image))
    || (value.drawingId !== undefined && !isDrawingId(value.drawingId))) {
    throw new Error('対応していない図面、または不正な図面データです。');
  }
  return { plan: value.plan, ...(value.drawingId !== undefined ? { drawingId: value.drawingId } : {}),
    ...(value.image !== undefined ? { image: value.image } : {}) };
}

export const decodeDrawing = raw => decodeDrawingDocument(raw).plan;

export function createDrawingStorage(getStorage = () => globalThis.localStorage) {
  return {
    load() {
      try {
        const raw = getStorage().getItem(DRAWING_KEY);
        return { ...(raw === null ? { plan: null } : decodeDrawingDocument(raw)), error: '' };
      } catch { return { plan: null, error: '保存した図面を読み込めませんでした。新規作成や図面ファイルから編集を続けられます。' }; }
    },
    save(plan, drawingId, image) {
      try { getStorage().setItem(DRAWING_KEY, encodeDrawing(plan, drawingId, image)); return { error: '' }; }
      catch { return { error: '図面を保存できませんでした。編集を続けるか、図面ファイルを書き出してください。' }; }
    },
  };
}
