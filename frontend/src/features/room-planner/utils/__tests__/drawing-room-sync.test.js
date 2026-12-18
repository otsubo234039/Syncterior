import test from 'node:test';
import assert from 'node:assert/strict';
import { roomForDrawing } from '../drawing-room-sync.js';
import { newDrawing } from '../drawing-document.js';

const plan = newDrawing();
const desk = { id: 'desk', type: 'desk', name: 'デスク', w: 1, d: .5, h: .7, x: 0, z: 0, rot: 0, color: '#123456' };
const room = { planKey: 'custom', customPlan: plan, items: [desk] };

test('同じ図面の部屋名や形状を変更しても家具の位置・寸法・色を維持する', () => {
  const next = { ...plan, name: '改名した図面', annotations: { rooms: [{ id: 'room', name: '寝室', points: [[1,1],[3,1],[3,3],[1,3]] }], dimensions: [] } };
  const result = roomForDrawing(room, next);
  assert.deepEqual(result.items, [desk]); assert.equal(result.customPlan, next);
  assert.equal(room.customPlan, plan);
});

test('家具と衝突する壁や家具が収まらない床は図面と配置の両方への適用を拒否する', () => {
  const next = { ...plan, walls: [{ id: 'wall', start: [4,1], end: [4,5], openings: [] }] };
  assert.equal(roomForDrawing(room, next), null);
  const small = newDrawing({ w: 1, d: 1, h: 2.5, name: '狭い図面' });
  assert.equal(roomForDrawing({ ...room, items: [{ ...desk, x: 2 }] }, small), null);
  assert.deepEqual(room.items, [desk]);
});

test('別図面の読み込みは家具なしで反映でき、不正な図面は家具リセット時も拒否する', () => {
  const next = { ...plan, walls: [{ id: 'wall', start: [4,1], end: [4,5], openings: [] }] };
  assert.deepEqual(roomForDrawing(room, next, false).items, []);
  for (const invalid of [null, { ...plan, w: NaN }, { ...plan, walls: [] , floors: [] }]) assert.equal(roomForDrawing(room, invalid, false), null);
  assert.deepEqual(room.items, [desk]);
});

test('全プリセットの初期家具は同じ形状の図面への変換でも壁と干渉せず維持できる', async () => {
  const { initialFurniture } = await import('../furniture.js');
  const { plans } = await import('../../data/plans.js');
  const { floorPlanFromPreset } = await import('../wall-items.js');
  for (const [key, preset] of Object.entries(plans)) {
    const items = initialFurniture(key);
    const next = roomForDrawing({ planKey: key, items }, floorPlanFromPreset(preset));
    assert.ok(next, preset.name); assert.deepEqual(next.items, items);
  }
});


test('取り込み後の縮尺補正でも通常家具を維持し、収まらない縮小では元配置を変更しない', async () => {
  const { calibrateFloorPlan } = await import('../floor-plan-calibration.js');
  const before = structuredClone(room);
  const expanded = calibrateFloorPlan(plan, [[0,0],[.5,0]], 6);
  assert.deepEqual(roomForDrawing(room, expanded).items, room.items);
  const edgeRoom = { ...room, items: [{ ...desk, x: 3 }] };
  const reduced = calibrateFloorPlan(plan, [[0,0],[.5,0]], 2);
  assert.equal(roomForDrawing(edgeRoom, reduced), null);
  assert.deepEqual(room, before);
  assert.equal(calibrateFloorPlan(expanded, [[0,0],[.5,0]], 6), expanded);
});
