import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog } from '../../data/catalog.js';
import { isFloorPlan } from '../floor-plan.js';
import { applyRoomOperation, isRoomLayout } from '../room-state.js';
import { findWallItemPosition, floorPlanFromPreset, poseFromWall, syncWallItems, wallFromItem, wallItemConsistent } from '../wall-items.js';

const plan = (patch = {}) => ({ version: 1, name: '壁テスト', w: 8, d: 6, h: 2.5, wallThickness: .2,
  floors: [{ id: 'floor', kind: 'room', points: [[0, 0], [8, 0], [8, 6], [0, 6]] }], walls: [], ...patch });
const entry = type => {
  // doorwall はカタログから外れた旧タイプ。保存済みデータの互換確認用に最小定義で補う。
  const found = catalog.find(item => item.type === type)
    ?? { type, name: type, w: 2.4, d: .12, h: 2.4, wallBacked: true, color: '#e3dccb' };
  const { category, ...fields } = found;
  return fields;
};
const wallItem = (type, patch = {}) => ({ ...entry(type), id: `${type}-1`, x: 0, z: 0, rot: 0, ...patch });
const room = (customPlan = plan()) => ({ planKey: 'custom', customPlan, items: [] });
const addWall = (type = 'partition', patch = {}) => {
  const item = wallItem(type, patch);
  const pose = findWallItemPosition(item, plan());
  assert.ok(pose, `${type} の配置位置が見つからない`);
  return applyRoomOperation(room(), { type: 'add', item: { ...item, ...pose } });
};

test('仕切り壁はcustomPlanの壁として追加され、開口を持つ扉付き壁はdoor開口が付く', () => {
  const plain = addWall('partition');
  assert.equal(plain.customPlan.walls.length, 1);
  assert.equal(plain.customPlan.walls[0].openings.length, 0);
  assert.equal(plain.items.length, 1);
  assert.equal(plain.items[0].wallId, plain.customPlan.walls[0].id);
  assert.ok(isRoomLayout(plain));

  const door = addWall('doorwall');
  const wall = door.customPlan.walls[0];
  assert.equal(wall.openings.length, 1);
  assert.equal(wall.openings[0].kind, 'door');
  assert.equal(wall.openings[0].bottom, 0);
  assert.ok(isRoomLayout(door));
});

test('壁家具はプリセット間取りへ追加できない', () => {
  const preset = { planKey: 'studio', items: [] };
  const item = wallItem('partition');
  const next = applyRoomOperation(preset, { type: 'add', item: { ...item, wallId: 'wall-x' } });
  assert.equal(next.items.length, 0);
  assert.equal(isRoomLayout({ ...preset, items: [item] }), false);
});

test('壁家具の移動・回転・削除がwalls[]へ反映される', () => {
  let value = addWall('partition');
  const wallId = value.items[0].wallId;

  const moved = applyRoomOperation(value, { type: 'update', id: 'partition-1', patch: { x: 1, z: .5 } });
  const movedWall = moved.customPlan.walls.find(wall => wall.id === wallId);
  assert.ok(movedWall);
  assert.equal(moved.items[0].x, 1);
  assert.equal(moved.items[0].z, .5);
  // 壁の中点は図面座標 (1 + w/2, .5 + d/2) = (5, 3.5)。
  assert.ok(Math.abs((movedWall.start[0] + movedWall.end[0]) / 2 - 5) < 1e-9);
  assert.ok(Math.abs((movedWall.start[1] + movedWall.end[1]) / 2 - 3.5) < 1e-9);
  assert.ok(isRoomLayout(moved));

  const rotated = applyRoomOperation(moved, { type: 'rotate', id: 'partition-1' });
  const rotatedWall = rotated.customPlan.walls.find(wall => wall.id === wallId);
  const oldLen = Math.hypot(movedWall.end[0] - movedWall.start[0], movedWall.end[1] - movedWall.start[1]);
  const newLen = Math.hypot(rotatedWall.end[0] - rotatedWall.start[0], rotatedWall.end[1] - rotatedWall.start[1]);
  assert.ok(Math.abs(oldLen - newLen) < 1e-9);
  assert.ok(isRoomLayout(rotated));

  const removed = applyRoomOperation(rotated, { type: 'remove', id: 'partition-1' });
  assert.equal(removed.items.length, 0);
  assert.equal(removed.customPlan.walls.length, 0);
  assert.ok(isRoomLayout(removed));
});

test('他の壁を横切る位置への移動は拒否され、壁とハンドルは変わらない', () => {
  const blocker = { id: 'wall-block', start: [4, 0], end: [4, 6], openings: [] };
  const customPlan = plan({ walls: [blocker] });
  const item = wallItem('partition', { x: -1.5, z: 0, rot: Math.PI / 2 });
  const pose = { x: -1.5, z: 0, rot: Math.PI / 2 };
  // 壁心 x=-1.5（図面 2.5）、z方向の壁は blocker と交差しない位置に置く。
  const value = applyRoomOperation(room(customPlan), { type: 'add', item: { ...item, ...pose } });
  assert.equal(value.items.length, 1);
  const wallId = value.items[0].wallId;

  // blocker を横切る水平壁の位置へ移動しようとする。
  const crossing = applyRoomOperation(value, { type: 'update', id: 'partition-1', patch: { x: 0, z: 0, rot: 0 } });
  assert.equal(crossing.items[0].x, -1.5);
  assert.equal(crossing.customPlan.walls.find(wall => wall.id === wallId).start[1], value.customPlan.walls.find(wall => wall.id === wallId).start[1]);
});

test('customPlan差し替えで壁の姿勢がハンドルへ再同期され、消えた壁のハンドルは取り除かれる', () => {
  let value = addWall('partition');
  const wallId = value.items[0].wallId;
  const edited = structuredClone(value.customPlan);
  const wall = edited.walls.find(value => value.id === wallId);
  wall.start = [1, 1];
  wall.end = [4, 1];

  const synced = applyRoomOperation(value, { type: 'change-plan', planKey: 'custom', customPlan: edited, items: value.items });
  assert.equal(synced.items.length, 1);
  assert.ok(wallItemConsistent(synced.items[0], synced.customPlan));
  assert.ok(Math.abs(synced.items[0].x - (2.5 - 4)) < 1e-9);

  const dropped = structuredClone(edited);
  dropped.walls = [];
  const next = applyRoomOperation(synced, { type: 'change-plan', planKey: 'custom', customPlan: dropped, items: synced.items });
  assert.equal(next.items.length, 0);
});

test('壁の両端と中点が床の内側にない配置は拒否される', () => {
  const narrow = plan({ floors: [{ id: 'floor', kind: 'room', points: [[0, 0], [3, 0], [3, 6], [0, 6]] }] });
  // 幅3m・奥行6mの床に7mの壁は縦横どちらにも収まらない。
  assert.equal(findWallItemPosition({ ...wallItem('partition'), w: 7 }, narrow), null);
});

test('壁FromItemとposeFromWallは相互に変換できる', () => {
  const customPlan = plan();
  const item = wallItem('partition', { x: .3, z: -.2, rot: Math.PI / 2 });
  const wall = wallFromItem(item, customPlan);
  const pose = poseFromWall(wall, customPlan);
  assert.ok(Math.abs(pose.x - item.x) < 1e-9);
  assert.ok(Math.abs(pose.z - item.z) < 1e-9);
  assert.ok(Math.abs(pose.rot - item.rot) < 1e-9);
  assert.ok(Math.abs(pose.w - item.w) < 1e-9);
});

test('プリセット間取りは図面データへ変換でき、外周壁とともに壁家具を追加できる', () => {
  const preset = { name: 'ワンルーム', w: 5.4, d: 4.2, h: 2.5 };
  const converted = floorPlanFromPreset(preset);
  assert.ok(isFloorPlan(converted));
  assert.equal(converted.walls.length, 4);

  const sofa = { id: 'sofa-1', type: 'sofa', name: 'ソファ', w: 1.6, d: .82, h: .78, color: '#7f9b76', x: 0, z: 0, rot: 0 };
  const value = applyRoomOperation({ planKey: 'studio', items: [sofa] },
    { type: 'change-plan', planKey: 'custom', customPlan: converted, items: [sofa] });
  assert.equal(value.planKey, 'custom');
  assert.equal(value.items.length, 1);

  const item = wallItem('doorwall');
  const pose = findWallItemPosition(item, converted, [sofa]);
  assert.ok(pose);
  const next = applyRoomOperation(value, { type: 'add', item: { ...item, ...pose } });
  assert.equal(next.customPlan.walls.length, 5);
  assert.equal(next.items.length, 2);
  assert.ok(isRoomLayout(next));
});

test('syncWallItemsは壁を失ったハンドルを捨てる', () => {
  let value = addWall('doorwall');
  const emptied = { ...value.customPlan, walls: [] };
  const items = syncWallItems(value.items, emptied);
  assert.equal(items.length, 0);
});
