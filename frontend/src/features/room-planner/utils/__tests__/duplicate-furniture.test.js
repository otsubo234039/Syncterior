import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duplicateFurnitureOperation } from '../duplicate-furniture.js';
import { applyRoomOperation, isRoomLayout } from '../room-state.js';
import { floorPlanFromPreset } from '../wall-items.js';
import { plans } from '../../data/plans.js';
import { createLocalRoomStorage } from '../local-room-storage.js';

const chair = { id: 'source', type: 'chair', name: '椅子', w: .5, d: .6, h: .8,
  x: 0, z: 0, rot: Math.PI / 2, color: '#123456' };
const makeRoom = item => ({ planKey: 'studio', items: [{ ...chair, ...item }] });
const duplicate = room => duplicateFurnitureOperation(room, 'source', () => 'copy');

test('種類・色・変更した寸法・向きを引き継ぎ、空き位置へ別IDで複製する', () => {
  const room = makeRoom({ w: .7 });
  const before = structuredClone(room);
  const operation = duplicate(room);
  assert.equal(operation.type, 'add');
  const { id, x, z, ...settings } = operation.item;
  const { id: sourceId, x: sourceX, z: sourceZ, ...original } = room.items[0];
  assert.equal(id, 'copy');
  assert.deepEqual(settings, original);
  assert.ok(Math.hypot(x - sourceX, z - sourceZ) > 0);
  assert.ok(isRoomLayout(applyRoomOperation(room, operation)));
  assert.deepEqual(room, before);
});

test('複製元の変更・削除は複製先を変更せず、個人保存から両方を復元する', () => {
  const room = makeRoom();
  const copied = applyRoomOperation(room, duplicate(room));
  const data = new Map();
  const storage = createLocalRoomStorage(() => ({ getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value) }));
  assert.equal(storage.save(copied).error, '');
  assert.deepEqual(storage.load().room.items, copied.items);
  const changed = applyRoomOperation(copied, { type: 'update', id: 'source', patch: { color: '#ffffff' } });
  const removed = applyRoomOperation(changed, { type: 'remove', id: 'source' });
  assert.deepEqual(removed.items, [copied.items[1]]);
  assert.equal(copied.items[0].color, '#123456');
});

test('199個から200個までは複製し、上限・空き場所なし・選択なし・重複IDを拒否する', () => {
  const room = makeRoom({ type: 'rug', flat: true });
  room.items = Array.from({ length: 199 }, (_, i) => ({ ...room.items[0], id: i === 0 ? 'source' : `rug-${i}` }));
  const full = applyRoomOperation(room, duplicate(room));
  assert.equal(full.items.length, 200);
  assert.equal(duplicate(full), null);
  assert.equal(duplicateFurnitureOperation(makeRoom(), 'missing'), null);
  assert.equal(duplicateFurnitureOperation(makeRoom(), 'source', () => 'source'), null);
  assert.equal(duplicateFurnitureOperation(makeRoom(), 'source', () => '不正ID'), null);
  const filled = makeRoom({ w: plans.studio.w, d: plans.studio.d, rot: 0 });
  assert.equal(duplicate(filled), null);
});

test('図面内の壁を避けて複製し、取込モデル参照と補正方向を維持する', () => {
  const room = makeRoom({ type: 'model', assetId: 'a'.repeat(64), modelUp: 'z', modelFront: 1 });
  room.planKey = 'custom';
  room.customPlan = floorPlanFromPreset(plans.studio);
  const result = applyRoomOperation(room, duplicate(room));
  assert.equal(result.items.length, 2);
  assert.equal(result.items[1].assetId, room.items[0].assetId);
  assert.equal(result.items[1].modelUp, 'z');
  assert.equal(result.items[1].modelFront, 1);
  assert.ok(isRoomLayout(result));
});

test('扉付き壁の向き・厚さ・開口設定を新しい壁IDと開口IDで複製する', () => {
  const plan = floorPlanFromPreset(plans.studio);
  const empty = { planKey: 'custom', customPlan: plan, items: [] };
  let room = applyRoomOperation(empty, { type: 'add', item: { ...chair,
    type: 'doorwall', wallBacked: true, w: 1.5, d: plan.wallThickness, h: plan.h, rot: Math.PI / 2 } });
  const sourceWall = room.customPlan.walls.at(-1);
  sourceWall.thicknessRatio = 2;
  sourceWall.openings[0].width = .5;
  room.items[0].d = plan.wallThickness * 2;
  assert.ok(isRoomLayout(room));
  const before = structuredClone(room);
  const operation = duplicate(room);
  assert.ok(operation);
  const copied = applyRoomOperation(room, operation);
  assert.equal(copied.items.length, 2);
  const copy = copied.items[1];
  assert.notEqual(copy.wallId, room.items[0].wallId);
  assert.equal(copy.rot, room.items[0].rot);
  assert.equal(copy.d, room.items[0].d);
  const wall = copied.customPlan.walls.at(-1);
  assert.equal(wall.thicknessRatio, 2);
  assert.equal(wall.openings[0].width, .5);
  assert.notEqual(wall.openings[0].id, sourceWall.openings[0].id);
  wall.openings[0].width = .4;
  assert.deepEqual(room, before);
  const removed = applyRoomOperation(copied, { type: 'remove', id: 'source' });
  assert.ok(removed.customPlan.walls.some(entry => entry.id === copy.wallId));
});

test('壁掛け家具の取付高さ・種類・向きを引き継ぐ', () => {
  const room = makeRoom({ type: 'outlet', wallMount: true, variant: '2', mountY: .4,
    w: .08, d: .02, h: .12, x: 0, z: -plans.studio.d / 2 + .055, rot: 0 });
  const operation = duplicate(room);
  assert.ok(operation);
  assert.equal(operation.item.mountY, .4);
  assert.equal(operation.item.variant, '2');
  assert.equal(operation.item.rot, 0);
  assert.notEqual(operation.item.x, room.items[0].x);
});


test('同時複製と同じ追加操作の再送でIDや上限を増やさない', () => {
  const room = makeRoom({ type: 'rug', flat: true });
  room.items = Array.from({ length: 199 }, (_, i) => ({ ...room.items[0], id: i === 0 ? 'source' : `rug-${i}` }));
  const first = duplicateFurnitureOperation(room, 'source', () => 'copy1');
  const second = duplicateFurnitureOperation(room, 'source', () => 'copy2');
  const full = applyRoomOperation(room, first);
  assert.equal(full.items.length, 200);
  assert.strictEqual(applyRoomOperation(full, first), full);
  assert.strictEqual(applyRoomOperation(full, second), full);
});


test('壁掛け家具が壁の端にあっても元と同じ位置や別の向きへ複製しない', () => {
  const room = makeRoom({ type: 'frame', wallMount: true, w: .4, d: .02, h: .3, rot: 0,
    x: plans.studio.w / 2 - .245, z: -plans.studio.d / 2 + .055, mountY: 1.6 });
  const operation = duplicate(room);
  assert.ok(operation);
  assert.equal(operation.item.rot, 0);
  assert.ok(Math.hypot(operation.item.x - room.items[0].x, operation.item.z - room.items[0].z) > 1e-8);
  assert.equal(operation.item.mountY, 1.6);
});
