import test from 'node:test';
import assert from 'node:assert/strict';
import { roomBoundaryDistance, roomLabelPoint, roomLabelLayout } from '../room-label.js';

test('同一外形の辺上の点を2cm動かしても部屋名の位置が飛ばない', () => {
  const rectangle = [[0,0],[4,0],[4,3],[0,3]];
  for (const y of [1.49, 1.51]) {
    const points = [[0,0],[4,0],[4,y],[4,3],[0,3]];
    assert.deepEqual(roomLabelPoint(points), roomLabelPoint(rectangle));
  }
});

for (const [name, points] of [
  ['L字', [[0,0],[6,0],[6,1],[1,1],[1,6],[0,6]]],
  ['細い廊下', [[0,0],[.4,0],[.4,4],[5,4],[5,4.4],[0,4.4]]],
  ['斜め壁', [[0,0],[5,1],[3,4],[1,3]]],
  ['中央が範囲外の凹形', [[0,0],[5,0],[5,5],[4,5],[4,1],[1,1],[1,5],[0,5]]],
  ['探索精度より細い凹形', [[0,0],[100,0],[100,.02],[.02,.02],[.02,100],[0,100]]],
]) test(`${name}の内側に余白を取り頂点の巡回・反転で表示位置を変えない`, () => {
  const before = structuredClone(points), label = roomLabelPoint(points);
  assert.ok(roomBoundaryDistance(label, points) > 0);
  for (let i = 0; i < points.length; i++) {
    const rotated = [...points.slice(i), ...points.slice(0, i)];
    assert.deepEqual(roomLabelPoint(rotated), label);
    assert.deepEqual(roomLabelPoint(rotated.toReversed()), label);
  }
  assert.deepEqual(points, before);
});

test('角の微小なずれで長方形の表示位置を大きく動かさない', () => {
  const p = roomLabelPoint([[0,0],[4,.01],[4,3],[0,3]]);
  assert.ok(Math.hypot(p[0] - 2, p[1] - 1.5) < .05);
});

test('再描画用の結果を再利用しても呼び出し元の変更を別の計算へ波及させない', () => {
  const points = [[0,0],[4,0],[4,3],[0,3]];
  const label = roomLabelPoint(points);
  label[0] = 100;
  assert.deepEqual(roomLabelPoint(points), [2,1.5]);
  points[1][0] = 8; points[2][0] = 8;
  assert.deepEqual(roomLabelPoint(points), [4,1.5]);
});

test('狭い部屋の名前を縮小・省略し面積が収まらないときは図上だけ省く', () => {
  const points = [[0,0],[1,0],[1,5],[0,5]], name = 'ウォークイン収納部屋';
  const layout = roomLabelLayout(points, name, .2, '5.00 m²');
  assert.ok(layout.fontSize >= .15 && layout.fontSize < .2);
  assert.ok(layout.name.length < name.length && layout.name.endsWith('…'));
  assert.equal(roomLabelLayout([[0,0],[.2,0],[.2,5],[0,5]], name, .2, '1.00 m²').areaText, '');
  assert.equal(roomLabelLayout([[0,0],[4,0],[4,3],[0,3]], 'リビング', .2, '12.00 m²').name, 'リビング');
});
