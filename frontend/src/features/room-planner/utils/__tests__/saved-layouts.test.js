import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserLayoutRepository, layoutName, SAVED_LAYOUTS_KEY, validateSavedLayout } from '../saved-layouts.js';
import { createRoomDocument, parseRoomDocument, LOCAL_ROOM_KEY } from '../local-room-storage.js';
import { newDrawing } from '../drawing-document.js';
import { initialFurniture } from '../furniture.js';
import { defaultSurfaces } from '../../data/surfaces.js';

const document = () => createRoomDocument({ planKey: 'studio', items: initialFurniture('studio'), revision: 7 }, undefined, defaultSurfaces);
function setup() {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  return { values, repository: createBrowserLayoutRepository(() => storage) };
}

test('名前付き配置を複数保存し、新しい順に一覧・IDで取得でき、自動保存と独立する', async () => {
  const { values, repository } = setup();
  values.set(LOCAL_ROOM_KEY, '自動保存');
  assert.deepEqual(await repository.list(), []);
  const first = await repository.create({ name: ' A案 ', document: document() });
  const second = await repository.create({ name: 'A案', document: document() });
  assert.equal(first.name, 'A案');
  assert.notEqual(first.id, second.id);
  assert.deepEqual((await repository.list()).map(value => value.id), [second.id, first.id]);
  assert.deepEqual(await repository.get(first.id), first);
  first.document.room.items.length = 0;
  assert.ok((await repository.get(first.id)).document.room.items.length > 0);
  assert.equal(values.get(LOCAL_ROOM_KEY), '自動保存');
  assert.equal('revision' in second.document.room, false);
});

test('名前は空白だけ・81文字以上・文字列以外を拒否し80文字を受理する', () => {
  for (const value of ['', '  ', 'a'.repeat(81), null, 1]) assert.throws(() => layoutName(value));
  assert.equal(layoutName(' あ'.repeat(40)), ' あ'.repeat(40).trim());
  assert.equal(layoutName('あ'.repeat(80)).length, 80);
});

test('第2版の図面ID・形状、第3版の家具モデル参照と床壁設定を保持する', async () => {
  const { repository } = setup();
  const custom = createRoomDocument({ planKey: 'custom', customPlan: newDrawing(), items: [] }, 'drawing-1', defaultSurfaces);
  const saved = await repository.create({ name: '図面', document: custom });
  assert.equal(saved.document.version, 2);
  assert.deepEqual(parseRoomDocument(saved.document).room.customPlan, custom.room.customPlan);
  assert.equal(saved.document.drawingId, 'drawing-1');
  const model = { id: 'model-1', type: 'model', name: '机', w: 1, d: 1, h: 1, x: 0, z: 0, rot: 0,
    color: '#ffffff', assetId: 'a'.repeat(64), modelUp: 'y', modelFront: 0 };
  const modelDocument = createRoomDocument({ planKey: 'studio', items: [model] }, undefined, defaultSurfaces);
  assert.equal(modelDocument.version, 3);
  assert.deepEqual((await repository.create({ name: '家具モデル', document: modelDocument })).document, modelDocument);
});

test('壊れた一覧・不正な配置・壁外・家具の重なりを拒否して保存内容を維持する', async () => {
  const { values, repository } = setup();
  const record = await repository.create({ name: '有効', document: document() });
  const original = values.get(SAVED_LAYOUTS_KEY);
  const invalid = document(); invalid.room.items[0].x = 100;
  await assert.rejects(repository.create({ name: '不正', document: invalid }));
  invalid.room.items[0].x = invalid.room.items[1].x;
  invalid.room.items[0].z = invalid.room.items[1].z;
  await assert.rejects(repository.create({ name: '重複', document: invalid }));
  assert.equal(values.get(SAVED_LAYOUTS_KEY), original);
  for (const raw of ['{', '{"version":2,"layouts":[]}', JSON.stringify({ version: 1, layouts: [record, record] })]) {
    values.set(SAVED_LAYOUTS_KEY, raw);
    await assert.rejects(repository.list());
    await assert.rejects(repository.create({ name: '上書きしない', document: document() }));
    assert.equal(values.get(SAVED_LAYOUTS_KEY), raw);
  }
  for (const createdAt of ['不正', 123, '2026-02-31T00:00:00.000Z']) {
    assert.throws(() => validateSavedLayout({ ...record, createdAt }));
  }
  assert.throws(() => parseRoomDocument(null));
  assert.throws(() => parseRoomDocument({ ...record.document, room: { ...record.document.room, revision: 1 } }));
});

test('50件の上限・存在しないID・保存領域の拒否・中止を扱う', async () => {
  const { values, repository } = setup();
  const record = await repository.create({ name: '配置', document: document() });
  values.set(SAVED_LAYOUTS_KEY, JSON.stringify({ version: 1, layouts: Array.from({ length: 50 }, (_, index) => ({ ...record, id: `layout-${index}` })) }));
  await assert.rejects(repository.create({ name: '上限', document: document() }), /50件/);
  await assert.rejects(repository.get('missing'), /見つかりません/);
  const signal = AbortSignal.abort();
  await assert.rejects(repository.list({ signal }), { name: 'AbortError' });
  await assert.rejects(repository.get('layout-1', { signal }), { name: 'AbortError' });
  await assert.rejects(repository.create({ name: '中止', document: document() }, { signal }), { name: 'AbortError' });
  const unavailable = createBrowserLayoutRepository(() => { throw new Error('拒否'); });
  await assert.rejects(unavailable.list(), /拒否/);
  await assert.rejects(unavailable.create({ name: '拒否', document: document() }), /拒否/);
});
