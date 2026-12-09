import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialDrawingView, moveDrawingView, zoomDrawingView } from '../drawing-view.js';

test('拡大は指定位置を保ち、縮小で全体表示へ戻る', () => {
  const next = zoomDrawingView(initialDrawingView, 2, [.25, .75]);
  assert.deepEqual(next, { zoom: 2, x: .125, y: .375 });
  assert.deepEqual(zoomDrawingView(next, 1), initialDrawingView);
  assert.deepEqual(initialDrawingView, { zoom: 1, x: 0, y: 0 });
});

test('倍率と表示位置を範囲内に制限し、不正な倍率や中心を適用しない', () => {
  assert.equal(zoomDrawingView(initialDrawingView, 100).zoom, 4);
  assert.deepEqual(zoomDrawingView(initialDrawingView, -1), initialDrawingView);
  const next = zoomDrawingView(initialDrawingView, 2);
  assert.deepEqual(moveDrawingView(next, -1, 9), { zoom: 2, x: 0, y: .5 });
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.equal(moveDrawingView(next, value, .5), next);
    assert.equal(zoomDrawingView(next, value), next);
    assert.equal(zoomDrawingView(next, 3, [value, .5]), next);
  }
});
