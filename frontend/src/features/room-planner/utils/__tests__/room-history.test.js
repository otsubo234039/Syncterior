import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoomHistory } from '../room-history.js';

test('元に戻した状態をやり直し、再度の取り消しに対応する', () => {
  const history = createRoomHistory();
  history.record({ value: 1 });
  assert.deepEqual(history.undo({ value: 2 }), { value: 1 });
  assert.deepEqual(history.redo({ value: 1 }), { value: 2 });
  assert.deepEqual(history.undo({ value: 2 }), { value: 1 });
});

test('取り消し後の新しい操作でやり直し履歴を破棄する', () => {
  const history = createRoomHistory();
  history.record({ value: 1 });
  history.undo({ value: 2 });
  history.record({ value: 3 });
  assert.deepEqual(history.getState(), { canUndo: true, canRedo: false });
  assert.equal(history.redo({ value: 3 }), null);
});

test('最大件数を超えた古い履歴だけを破棄する', () => {
  const history = createRoomHistory(2);
  history.record({ value: 0 });
  history.record({ value: 1 });
  history.record({ value: 2 });
  assert.deepEqual(history.undo({ value: 3 }), { value: 2 });
  assert.deepEqual(history.undo({ value: 2 }), { value: 1 });
  assert.equal(history.undo({ value: 1 }), null);
});
