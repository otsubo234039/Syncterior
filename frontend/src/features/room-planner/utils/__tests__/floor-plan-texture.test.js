import assert from 'node:assert/strict';
import { test } from 'node:test';
import { floorPlanTextureRepeat, normalizeFloorPlanUv } from '../floor-plan-texture.js';

test('取込間取りの床UVを部屋の幅と奥行きに正規化してテクスチャを一様に繰り返す', () => {
  const plan = { w: 8, d: 6 };
  assert.deepEqual(normalizeFloorPlanUv(-4, -3, plan), [0, 0]);
  assert.deepEqual(normalizeFloorPlanUv(0, 0, plan), [.5, .5]);
  assert.deepEqual(normalizeFloorPlanUv(4, 3, plan), [1, 1]);
  assert.deepEqual(floorPlanTextureRepeat(plan), [8 / 1.5, 6 / 1.5]);
});
