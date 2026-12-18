import test from 'node:test';
import assert from 'node:assert/strict';
import { drawingImageDocument, isDrawingImage, restoreDrawingImage } from '../drawing-image.js';
import { createDrawingStorage, decodeDrawingDocument, encodeDrawing, newDrawing } from '../drawing-document.js';
import { createLocalRoomStorage, createRoomDocument, parseRoomDocument } from '../local-room-storage.js';
import { createBrowserLayoutRepository } from '../saved-layouts.js';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const image = () => ({ preview: png, width: 1, height: 1 });
const memory = () => {
  const data = new Map();
  return { data, storage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) } };
};

test('解析後のPNGだけを図面・個人配置に保存し、画素配列・元画像・範囲・マスク・候補を混ぜない', () => {
  const runtime = { ...image(), pixels: { data: new Uint8Array([1,2,3,4]) }, sourceWidth: 2000,
    backgroundMask: new Uint8Array(1), roomCandidates: [], crop: { x: 0 }, original: '原本' };
  assert.deepEqual(drawingImageDocument(runtime), image());
  const plan = newDrawing(), before = structuredClone(plan);
  const decoded = decodeDrawingDocument(encodeDrawing(plan, 'drawing', runtime));
  assert.deepEqual(decoded, { plan, drawingId: 'drawing', image: image() });
  assert.deepEqual(plan, before);
  const { storage } = memory();
  const drawing = createDrawingStorage(() => storage);
  assert.equal(drawing.save(plan, 'drawing', runtime).error, '');
  assert.deepEqual(drawing.load(), { ...decoded, error: '' });
  const personal = createLocalRoomStorage(() => storage);
  const room = { planKey: 'custom', customPlan: plan, items: [] };
  assert.equal(personal.save(room, 'drawing', undefined, runtime).error, '');
  assert.deepEqual(personal.load().image, image());
  assert.deepEqual(personal.load().room, room);
  assert.equal(Object.hasOwn(personal.load().room, 'image'), false);
  assert.equal(decodeDrawingDocument(encodeDrawing(plan)).image, undefined);
});

test('外部URL・SVG・不正なPNG・寸法の偽装・巨大画像・未知フィールドを拒否する', () => {
  const huge = Buffer.from(png.split(',')[1], 'base64'); huge.writeUInt32BE(1025, 16);
  for (const bad of [null, {}, { ...image(), preview: 'https://example.com/image.png' },
    { ...image(), preview: 'data:image/svg+xml;base64,PHN2Zy8+' },
    { ...image(), preview: 'data:image/png;base64,YmFk' }, { ...image(), preview: png + '$' },
    { ...image(), width: 2 }, { ...image(), height: NaN }, { ...image(), original: '秘密' },
    { ...image(), preview: 'data:image/png;base64,' + huge.toString('base64'), width: 1025 },
    { ...image(), preview: png + 'A'.repeat(6_000_000) }]) {
    assert.equal(isDrawingImage(bad), false);
    assert.throws(() => decodeDrawingDocument(JSON.stringify({ version: 1, plan: newDrawing(), image: bad })));
  }
  const preset = createRoomDocument({ planKey: 'studio', items: [] });
  assert.throws(() => parseRoomDocument({ ...preset, image: image() }));
});

test('下絵付きの保存失敗では前のデータを維持し、再試行と画像なし旧形式を扱う', () => {
  const { data, storage } = memory();
  let denied = false;
  const adapter = { ...storage, setItem: (key, value) => { if (denied) throw new Error('quota'); storage.setItem(key, value); } };
  const drawing = createDrawingStorage(() => adapter), plan = newDrawing();
  assert.equal(drawing.save(plan, 'old').error, '');
  const before = new Map(data); denied = true;
  assert.ok(drawing.save(plan, 'new', image()).error);
  assert.deepEqual(data, before); denied = false;
  assert.equal(drawing.save(plan, 'new', image()).error, '');
  assert.equal(drawing.load().image.preview, png);
  const personal = createLocalRoomStorage(() => adapter), room = { planKey: 'custom', customPlan: plan, items: [] };
  assert.equal(personal.save(room, 'old').error, '');
  const previous = new Map(data); denied = true;
  assert.ok(personal.save(room, 'new', undefined, image()).error);
  assert.deepEqual(data, previous);
});

test('名前付き配置でも下絵を維持し、図面形状や共有用のroomへ画像を混ぜない', async () => {
  const { storage } = memory(), repository = createBrowserLayoutRepository(() => storage);
  const room = { planKey: 'custom', customPlan: newDrawing(), items: [] };
  const record = await repository.create({ name: '下絵付き', document: createRoomDocument(room, 'drawing', undefined, image()) });
  assert.deepEqual((await repository.get(record.id)).document.image, image());
  assert.deepEqual((await repository.list())[0].document.room, room);
  assert.equal(Object.hasOwn(room.customPlan, 'image'), false);
});

test('下絵復元の中止・読込失敗・寸法不一致でbitmapを解放し、遅い結果を適用しない', async () => {
  const original = globalThis.createImageBitmap;
  let closeCount = 0;
  try {
    const controller = new AbortController();
    let resolve;
    globalThis.createImageBitmap = () => new Promise(done => { resolve = done; });
    const pending = restoreDrawingImage(image(), { signal: controller.signal });
    controller.abort();
    resolve({ width: 1, height: 1, close: () => closeCount++ });
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(closeCount, 1);
    globalThis.createImageBitmap = async () => ({ width: 2, height: 1, close: () => closeCount++ });
    await assert.rejects(restoreDrawingImage(image()), /寸法/);
    assert.equal(closeCount, 2);
    globalThis.createImageBitmap = async () => { throw new Error('壊れたPNG'); };
    await assert.rejects(restoreDrawingImage(image()), /保存した下絵を読み込めません/);
  } finally {
    if (original) globalThis.createImageBitmap = original; else delete globalThis.createImageBitmap;
  }
});
