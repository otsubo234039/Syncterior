import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openingFurnitureItems } from '../opening-items.js';

const plan = (patch = {}) => ({ version: 1, name: '開口テスト', w: 8, d: 6, h: 2.5, wallThickness: .2,
  floors: [{ id: 'floor', kind: 'room', points: [[0, 0], [8, 0], [8, 6], [0, 6]] }], walls: [], ...patch });

test('壁の開口が扉・窓の参照アイテムへ変換される', () => {
  const customPlan = plan({ walls: [{ id: 'wall-1', start: [0, 3], end: [8, 3], openings: [
    { id: 'o-door', kind: 'door', offset: 1, width: .9, height: 2, bottom: 0 },
    { id: 'o-win', kind: 'window', offset: 4, width: 1.2, height: 1, bottom: 1 },
  ] }] });
  const items = openingFurnitureItems(customPlan);
  assert.equal(items.length, 2);

  const door = items.find(item => item.openingId === 'o-door');
  assert.equal(door.type, 'door');
  assert.equal(door.name, '扉');
  assert.equal(door.wallId, 'wall-1');
  assert.equal(door.id, 'opening:o-door');
  assert.ok(door.opening);
  assert.equal(door.w, .9);
  assert.equal(door.h, 2);
  assert.equal(door.mountY, 1);
  // 壁は図面座標 y=3 → 世界 z = 3 - 6/2 = 0。開口中心は start + (offset + width/2)。
  assert.ok(Math.abs(door.x - (1 + .45 - 4)) < 1e-9);
  assert.ok(Math.abs(door.z - 0) < 1e-9);
  assert.ok(Math.abs(door.rot) < 1e-9);

  const win = items.find(item => item.openingId === 'o-win');
  assert.equal(win.type, 'window');
  assert.equal(win.name, '窓');
  assert.equal(win.mountY, 1.5);
  assert.ok(Math.abs(win.x - (4 + .6 - 4)) < 1e-9);
});

test('斜めの壁でも開口中心が壁に沿って配置される', () => {
  const customPlan = plan({ walls: [{ id: 'wall-1', start: [0, 0], end: [4, 4], openings: [
    { id: 'o-door', kind: 'door', offset: 1, width: 1, height: 2, bottom: 0 },
  ] }] });
  const [item] = openingFurnitureItems(customPlan);
  const along = 1 + .5;
  const len = Math.hypot(4, 4);
  assert.ok(Math.abs(item.x - (along / len * 4 - 4)) < 1e-9);
  assert.ok(Math.abs(item.z - (along / len * 4 - 3)) < 1e-9);
  // atan2(-dz, dx) = atan2(-4, 4) = -π/4 → 0〜2πへ正規化。
  assert.ok(Math.abs(item.rot - (Math.PI * 2 - Math.PI / 4)) < 1e-9);
});

test('開口がない壁やwalls未定義では空配列を返す', () => {
  assert.deepEqual(openingFurnitureItems(plan()), []);
  assert.deepEqual(openingFurnitureItems(plan({ walls: [{ id: 'w', start: [0, 0], end: [4, 0], openings: [] }] })), []);
  assert.deepEqual(openingFurnitureItems(null), []);
});

test('openingPatchFromItemはアイテムの姿勢から開口パッチを逆算する', async () => {
  const { openingPatchFromItem } = await import('../opening-items.js');
  const customPlan = plan({ walls: [{ id: 'wall-1', start: [0, 3], end: [8, 3], openings: [
    { id: 'o-door', kind: 'door', offset: 1, width: .9, height: 2, bottom: 0 },
    { id: 'o-win', kind: 'window', offset: 4, width: 1.2, height: 1, bottom: 1 },
  ] }] });
  const items = openingFurnitureItems(customPlan);
  const door = items.find(item => item.openingId === 'o-door');
  const win = items.find(item => item.openingId === 'o-win');

  // 窓の高さを1.4へ：mountY=1.5のままでは底が負になるため、取付高さも更新した姿勢を渡す。
  const patch = openingPatchFromItem({ ...win, h: 1.4, mountY: 1.7 }, customPlan);
  assert.equal(patch.openingId, 'o-win');
  assert.equal(patch.width, 1.2);
  assert.ok(Math.abs(patch.offset - 4) < 1e-9);
  assert.ok(Math.abs(patch.bottom - 1) < 1e-9);
  assert.equal(patch.height, 1.4);

  // 扉はmountYに関わらず底が0に固定される。
  const doorPatch = openingPatchFromItem({ ...door, h: 2.2, mountY: 1.1 }, customPlan);
  assert.equal(doorPatch.bottom, 0);
  assert.equal(doorPatch.height, 2.2);
});

test('玄関扉の開口は扉アイテムとして導出され、entranceフラグと底0のパッチを持つ', async () => {
  const { openingPatchFromItem } = await import('../opening-items.js');
  const customPlan = plan({ walls: [{ id: 'wall-1', start: [0, 3], end: [8, 3], openings: [
    { id: 'o-entrance', kind: 'entrance', offset: 1, width: .85, height: 2, bottom: 0 },
  ] }] });
  const [item] = openingFurnitureItems(customPlan);
  assert.equal(item.type, 'door');
  assert.equal(item.name, '玄関扉');
  assert.equal(item.entrance, true);
  assert.equal(item.mountY, 1);
  const patch = openingPatchFromItem({ ...item, h: 2.1, mountY: 1.05 }, customPlan);
  assert.equal(patch.bottom, 0);
  assert.equal(patch.height, 2.1);
});

test('ガラス引き戸の開口はglassdoorアイテムとして導出され、底0のパッチを持つ', async () => {
  const { openingPatchFromItem } = await import('../opening-items.js');
  const customPlan = plan({ walls: [{ id: 'wall-1', start: [0, 3], end: [8, 3], openings: [
    { id: 'o-glass', kind: 'glassdoor', offset: 5, width: 1.8, height: 2, bottom: 0, open: true },
  ] }] });
  const [item] = openingFurnitureItems(customPlan);
  assert.equal(item.type, 'glassdoor');
  assert.equal(item.name, 'ガラス引き戸');
  assert.equal(item.open, true);
  assert.equal(item.entrance, false);
  const patch = openingPatchFromItem({ ...item, h: 1.8, mountY: .9 }, customPlan);
  assert.equal(patch.bottom, 0);
  assert.equal(patch.height, 1.8);
});

test('開口アイテムは開閉状態を持ち、幅変更は左端を維持する', async () => {
  const { openingPatchFromItem } = await import('../opening-items.js');
  const customPlan = plan({ walls: [{ id: 'wall-1', start: [0, 3], end: [8, 3], openings: [
    { id: 'o-door', kind: 'door', offset: 1, width: .9, height: 2, bottom: 0, open: true },
  ] }] });
  const [item] = openingFurnitureItems(customPlan);
  assert.equal(item.open, true);
  // 幅を壁端まで広げても左端（offset）は動かない。
  const patch = openingPatchFromItem({ ...item, w: 5 }, customPlan);
  assert.equal(patch.offset, 1);
  assert.equal(patch.width, 5);
});
