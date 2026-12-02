import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plans } from '../../data/plans.js';
import { findWallMountPosition, rotateWallMountPose } from '../wall-mount.js';
import { applyRoomOperation, isRoomLayout } from '../room-state.js';

const windowItem = (patch = {}) => ({ id: 'win', type: 'window', name: '窓', wallMount: true,
  w: 1.2, d: .08, h: 1.2, color: '#f2f0ea', x: 0, z: 0, rot: 0, ...patch });

const customPlan = () => ({ version: 1, name: '壁掛け用', w: 8, d: 6, h: 2.5, wallThickness: .2,
  floors: [{ id: 'floor', kind: 'room', points: [[0, 0], [8, 0], [8, 6], [0, 6]] }],
  walls: [{ id: 'wall', start: [4, 0], end: [4, 6], openings: [] }] });

test('プリセット間取りでは壁掛け家具が最寄りの壁の内側へ吸着する', () => {
  const pose = findWallMountPosition(windowItem(), plans.studio);
  assert.ok(pose);
  // 北壁（z=-2.1）の内側面へ、額縁の裏面が接する位置。窓の奥行0.08・壁厚0.09。
  assert.ok(Math.abs(pose.z - (-2.1 + .045 + .04)) < 1e-9);
  assert.ok(Math.abs(pose.x) < 1e-9);
  assert.equal(pose.rot, 0);
  const item = { ...windowItem(), ...pose };
  assert.ok(isRoomLayout({ planKey: 'studio', items: [item] }));
});

test('壁掛け家具の移動は最寄りの壁へ吸着し、部屋の中央へは置けない', () => {
  const room = { planKey: 'studio', items: [{ ...windowItem(), x: 0, z: -2.015, rot: 0 }] };
  const moved = applyRoomOperation(room, { type: 'update', id: 'win', patch: { x: 1, z: 1 } });
  const item = moved.items[0];
  // 南壁（z=2.1）の内側へ回り、前面が部屋側（-Z）を向く。
  assert.ok(Math.abs(item.z - (2.1 - .045 - .04)) < 1e-9);
  assert.ok(Math.abs(item.rot - Math.PI) < 1e-9);
  assert.ok(isRoomLayout(moved));
});

test('壁掛け家具の回転は次の壁への付け替えになる', () => {
  const item = { ...windowItem(), x: 0, z: -2.015, rot: 0 };
  const pose = rotateWallMountPose(item, plans.studio);
  assert.ok(pose);
  assert.notDeepEqual(pose, item);
  assert.ok(isRoomLayout({ planKey: 'studio', items: [{ ...item, ...pose }] }));
});

test('取込間取りでは壁の厚みを考慮して内側の面へ付ける', () => {
  const plan = customPlan();
  const pose = findWallMountPosition(windowItem(), plan);
  assert.ok(pose);
  // 壁心x=0・厚さ0.2 → 内側面x=-0.1。窓の奥行0.08で中心はx=-0.14。
  assert.ok(Math.abs(pose.x - (-.14)) < 1e-9);
  assert.ok(Math.abs(pose.z) < 1e-9);
  assert.ok(Math.abs(pose.rot - (Math.PI * 1.5)) < 1e-9);
});

test('壁がない取込間取りでは壁掛け家具の移動を拒否する', () => {
  const plan = customPlan();
  plan.walls = [];
  const room = { planKey: 'custom', customPlan: plan,
    items: [{ ...windowItem(), x: -.14, z: 0, rot: Math.PI * 1.5 }] };
  const moved = applyRoomOperation(room, { type: 'update', id: 'win', patch: { x: 1, z: 1 } });
  assert.equal(moved.items[0], room.items[0]);
});

test('壁掛け家具のサイズ変更後も壁に吸着したままになる', () => {
  const room = { planKey: 'studio', items: [{ ...windowItem(), x: 0, z: -2.015, rot: 0 }] };
  const resized = applyRoomOperation(room, { type: 'update', id: 'win', patch: { w: 2 } });
  const item = resized.items[0];
  assert.equal(item.w, 2);
  assert.ok(Math.abs(item.z - (-2.1 + .045 + .04)) < 1e-9);
});
