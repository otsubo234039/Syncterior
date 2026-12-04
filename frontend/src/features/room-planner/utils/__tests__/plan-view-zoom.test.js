import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialPlanView, panPlanView, zoomPlanView } from '../plan-view-zoom.js';

test('指定位置を保ったまま平面図を拡大・縮小する', () => {
  const zoomed = zoomPlanView(initialPlanView, 1.25, [0.75, 0.25]);
  assert.deepEqual(zoomed, { zoom: 1.25, focusX: 0.55, focusY: 0.45 });
  assert.deepEqual(zoomPlanView(zoomed, 1, [0.75, 0.25]), initialPlanView);
});

test('倍率と注視位置を範囲内に制限し、不正な値は適用しない', () => {
  assert.equal(zoomPlanView(initialPlanView, 100).zoom, 3);
  assert.equal(zoomPlanView(initialPlanView, 0).zoom, 0.5);
  const edgeView = { zoom: 2, focusX: 0.99, focusY: 0.01 };
  assert.deepEqual(zoomPlanView(edgeView, 3, [1, 0]), { zoom: 3, focusX: 1, focusY: 0 });

  for (const value of [NaN, Infinity, -Infinity]) {
    assert.equal(zoomPlanView(initialPlanView, value), initialPlanView);
    assert.equal(zoomPlanView(initialPlanView, 2, [value, 0.5]), initialPlanView);
  }
  assert.equal(zoomPlanView(initialPlanView, 2, [0.5]), initialPlanView);
});

test('ドラッグ移動で注視位置を変え、範囲外へは移動しない', () => {
  const zoomed = { zoom: 2, focusX: 0.5, focusY: 0.5 };
  assert.deepEqual(panPlanView(zoomed, 0.1, -0.2), { zoom: 2, focusX: 0.4, focusY: 0.7 });
  assert.deepEqual(panPlanView(zoomed, 2, -2), { zoom: 2, focusX: 0, focusY: 1 });
  assert.equal(panPlanView(zoomed, NaN, 0), zoomed);
});
