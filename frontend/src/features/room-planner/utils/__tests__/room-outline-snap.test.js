import test from 'node:test';
import assert from 'node:assert/strict';
import { snapRoomOutlinePoint as snap } from '../room-outline-snap.js';

const wall = (start, end) => ({ start, end });
const plan = { w: 8, d: 6, walls: [wall([1,1], [7,1]), wall([4,0], [4,5]), wall([1,3], [3,5])] };

test('壁の中心線・端点・交点・斜め壁へ吸着し元の図面を変更しない', () => {
  const before = structuredClone(plan);
  assert.deepEqual(snap(plan, [2,1.05], .1), [2,1]);
  assert.deepEqual(snap(plan, [1.05,1.02], .1), [1,1]);
  assert.deepEqual(snap(plan, [4.04,1.02], .1), [4,1]);
  assert.deepEqual(snap(plan, [2.02,3.98], .1), [2,4]);
  assert.deepEqual(plan, before);
});

test('画面距離相当の範囲外や不正な入力では吸着しない', () => {
  assert.equal(snap(plan, [2,1.2], .1), null);
  assert.deepEqual(snap(plan, [2,1.05], .1), [2,1]);
  assert.equal(snap(plan, [2,1.05], .025), null);
  for (const radius of [0, -1, NaN, Infinity]) assert.equal(snap(plan, [2,1], radius), null);
  for (const point of [[NaN,1], [-1,1], [9,1], [1], null]) assert.equal(snap(plan, point, .1), null);
  assert.equal(snap(plan, [2,1], .1, NaN), null);
  assert.equal(snap({ w: 8, d: 6, walls: [wall([1,1], [1,1]), wall([NaN,0], [1,1])] }, [1,1], .1), null);
  assert.equal(snap({ w: 8, d: 6, walls: [] }, [1,1], .1), null);
});

test('近接する別壁が曖昧な場合は吸着せず重複壁や配列順では結果を変えない', () => {
  const walls = [wall([1,1], [7,1]), wall([1,1.1], [7,1.1])];
  assert.equal(snap({ ...plan, walls }, [3,1.05], .2, .03), null);
  assert.deepEqual(snap({ ...plan, walls }, [3,1.01], .2, .03), [3,1]);
  assert.deepEqual(snap({ ...plan, walls: [walls[0], walls[0]] }, [3,1.01], .2, .03), [3,1]);
  const reversed = { ...plan, walls: plan.walls.toReversed().map(w => wall(w.end, w.start)) };
  assert.deepEqual(snap(reversed, [4.04,1.02], .1), snap(plan, [4.04,1.02], .1));
});
