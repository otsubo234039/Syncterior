import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passageDoors, canPassThroughDoor, findBlockingDoor } from '../door-passage.js';

const sofa = { id: 'sofa', type: 'sofa', w: 2, d: .9, h: .8 };
const entrance = { id: 'opening:e', type: 'door', entrance: true, w: .85, h: 2, d: .12 };
const door = { id: 'opening:d', type: 'door', w: .9, h: 2, d: .12 };
const glassdoor = { id: 'glass-1', type: 'glassdoor', w: 1.8, h: 2, d: .06 };

test('玄関扉が通行判定の先頭に並ぶ', () => {
  const doors = passageDoors([door, sofa, glassdoor, entrance]);
  assert.deepEqual(doors.map(d => d.id), ['opening:e', 'opening:d', 'glass-1']);
});

test('窓や家具は扉の対象にならない', () => {
  const doors = passageDoors([{ id: 'w', type: 'window', w: 1, h: 1 }, sofa]);
  assert.deepEqual(doors, []);
});

test('家具は向きを変えて運べるので小さい水平辺と高さで判定する', () => {
  // ソファ 2.0×0.9：幅0.9の扉は小さい辺0.9で通れる。高さ2.1の家具は扉の高さ2を超えて通れない。
  assert.equal(canPassThroughDoor(sofa, door), true);
  assert.equal(canPassThroughDoor({ ...sofa, w: 1, d: 1 }, door), false);
  assert.equal(canPassThroughDoor({ ...sofa, h: 2.1 }, door), false);
  assert.equal(canPassThroughDoor(sofa, { id: 'x', type: 'table' }), true);
});

test('玄関扉から順に判定し、最初に通れない扉を返す', () => {
  // ソファは玄関扉（幅0.85）には入らないが、内装扉（幅0.9）には入る。
  // 大きい家具は両方に入らないので玄関扉が先に返る。
  assert.equal(findBlockingDoor(sofa, passageDoors([door, entrance])), entrance);
  const small = { ...sofa, w: .8, d: .5 };
  assert.equal(findBlockingDoor(small, passageDoors([door, entrance])), null);
  // 玄関扉がなければ内装扉で判定する。
  const blocked = { ...sofa, w: 1, d: 1 };
  assert.equal(findBlockingDoor(blocked, passageDoors([glassdoor, door])), door);
});
