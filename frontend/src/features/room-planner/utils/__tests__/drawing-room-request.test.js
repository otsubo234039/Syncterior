import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrawingRoomRequest } from '../drawing-room-request.js';

function setup(factory) {
  const workers = [], states = [], timeouts = new Map();
  let id = 0;
  const timers = { setTimeout(fn) { timeouts.set(++id, fn); return id; }, clearTimeout(key) { timeouts.delete(key); } };
  const request = createDrawingRoomRequest(factory ?? (() => {
    const worker = { terminated: false, postMessage(plan) { this.plan = plan; }, terminate() { this.terminated = true; } };
    workers.push(worker); return worker;
  }), state => states.push(state), timers);
  return { request, workers, states, timeouts };
}

test('UndoでAからBを経てAへ戻っても古いWorkerの結果は採用せず再検出する', () => {
  const { request, workers, states, timeouts } = setup();
  request.detect({ name: 'A' }, 'A');
  request.detect({ name: 'B' }, 'B');
  request.detect({ name: 'A' }, 'A');
  workers[0].onmessage({ data: { candidates: [{ id: '古い候補' }] } });
  assert.equal(states.at(-1).busy, true);
  workers[2].onmessage({ data: { candidates: [{ id: '新しい候補' }] } });
  assert.deepEqual(states.at(-1).candidates, [{ id: '新しい候補' }]);
  assert.equal(states.at(-1).busy, false);
  assert.ok(workers.every(worker => worker.terminated));
  assert.equal(timeouts.size, 0);
});

test('取消後も同じ図面を再検出でき、取消前のエラーは現在の解析に影響しない', () => {
  const { request, workers, states } = setup();
  request.detect({}, '同じ図面'); request.cancel(); request.detect({}, '同じ図面');
  workers[0].onerror(); assert.equal(states.at(-1).busy, true);
  workers[1].onmessage({ data: { candidates: [] } });
  assert.equal(states.at(-1).busy, false);
  assert.match(states.at(-1).message, /候補がありません/);
});

for (const [name, data] of [['候補を持たない応答', {}], ['空の応答', null], ['Workerの失敗', { error: '失敗' }]]) {
  test(`${name}でも検出中を解除して再実行できる`, () => {
    const { request, workers, states } = setup();
    request.detect({}, '図面'); workers[0].onmessage({ data });
    assert.equal(states.at(-1).busy, false);
    assert.match(states.at(-1).message, /検出できません/);
    request.detect({}, '図面'); assert.equal(states.at(-1).busy, true); request.stop();
  });
}

test('タイムアウトと終了処理はWorkerとタイマーを解放し、遅延結果を捨てる', () => {
  const { request, workers, states, timeouts } = setup();
  request.detect({}, '図面'); [...timeouts.values()][0]();
  assert.equal(states.at(-1).busy, false); assert.equal(timeouts.size, 0);
  const count = states.length;
  workers[0].onmessage({ data: { candidates: [] } }); assert.equal(states.length, count);
  request.detect({}, '図面'); request.stop(); assert.equal(timeouts.size, 0);
  assert.ok(workers.every(worker => worker.terminated));
});

test('Workerの生成や送信に失敗しても検出中を解除する', () => {
  for (const factory of [() => { throw new Error('生成失敗'); }, () => ({ postMessage() { throw new Error('送信失敗'); }, terminate() {} })]) {
    const { request, states, timeouts } = setup(factory);
    request.detect({}, '図面'); assert.equal(states.at(-1).busy, false); assert.equal(timeouts.size, 0);
  }
});
