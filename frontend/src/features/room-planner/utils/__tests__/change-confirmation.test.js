import test from 'node:test';
import assert from 'node:assert/strict';
import { createChangeConfirmation } from '../change-confirmation.js';

test('確認するまで変更を許可せず、承認は一度だけ返す', async () => {
  const confirmation = createChangeConfirmation();
  const details = { title: '間取りを変更しますか？' };
  let calls = 0;
  const unsubscribe = confirmation.subscribe(() => calls++);
  const answer = confirmation.ask(details);
  assert.equal(confirmation.getSnapshot(), details);
  confirmation.confirm(); confirmation.confirm();
  assert.equal(await answer, true);
  assert.equal(confirmation.getSnapshot(), null);
  assert.equal(calls, 2);
  unsubscribe();
});

test('キャンセルと破棄は承認せず、繰り返しても通知を増やさない', async () => {
  const confirmation = createChangeConfirmation();
  const answer = confirmation.ask({ title: '図面を置き換えますか？' });
  confirmation.cancel(); confirmation.cancel();
  assert.equal(await answer, false);
  assert.equal(confirmation.getSnapshot(), null);
});

test('別の確認要求へ差し替えると古い要求を取り消す', async () => {
  const confirmation = createChangeConfirmation();
  const first = confirmation.ask({ title: '最初の確認' });
  const second = confirmation.ask({ title: '次の確認' });
  assert.equal(await first, false);
  assert.equal(confirmation.getSnapshot().title, '次の確認');
  confirmation.confirm();
  assert.equal(await second, true);
});

test('確認中に図面や共同編集の状態が変わった場合は承認しても適用しない', async () => {
  const confirmation = createChangeConfirmation();
  let generation = 1;
  const answer = confirmation.ask({ title: '変更の確認' }, () => generation === 1);
  generation++;
  confirmation.confirm();
  assert.equal(await answer, false);
});
