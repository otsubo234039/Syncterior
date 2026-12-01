import { test, expect } from './fixtures/test.js';
import { openLayout, reloadLayout, startWithEmptyRoom } from './fixtures/workspace.js';

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.items);

test('家具の重なる移動・回転を拒否し、接触位置と同じ座標の再入力は受け入れて保存できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await page.getByRole('combobox', { name: '床', exact: true }).selectOption('carpet');
  await page.getByRole('combobox', { name: '壁', exact: true }).selectOption('gray');
  await page.getByRole('button', { name: /^デスク/ }).click();
  const first = (await saved(page))[0];
  await page.getByRole('button', { name: /^ダイニングチェア/ }).click();
  // 追加時は中央の机を避け、既存の位置を変えない。
  const added = await saved(page);
  expect(added).toHaveLength(2);
  expect(added[0]).toEqual(first);
  expect(Math.abs(added[1].x) >= .84 || Math.abs(added[1].z) >= .55).toBe(true);
  const x = page.getByLabel('左右位置 (X)');
  const z = page.getByLabel('前後位置 (Z)');
  await z.fill('0');
  await x.fill('0.84');
  await expect(x).toHaveValue('0.8');
  await expect.poll(async () => (await saved(page))[1].x).toBe(.84);
  await expect(page.getByRole('alert')).toHaveCount(0);
  const touching = await saved(page);
  await x.fill('0');
  await expect(page.getByRole('alert')).toContainText('家具が重なるため移動できません');
  expect(await saved(page)).toEqual(touching);
  await x.fill('0.84');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: '90° 回転' }).click();
  await expect(page.getByRole('alert')).toContainText('家具が重なるため回転できません');
  expect(await saved(page)).toEqual(touching);
  await z.fill('1');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: '90° 回転' }).click();
  await expect.poll(async () => (await saved(page))[1].rot).toBeCloseTo(Math.PI / 2);
  const moved = await saved(page);
  await reloadLayout(page);
  expect(await saved(page)).toEqual(moved);
  await expect(page.getByRole('combobox', { name: '床', exact: true })).toHaveValue('carpet');
  await expect(page.getByRole('combobox', { name: '壁', exact: true })).toHaveValue('gray');
});

test('共有APIは重なる更新と同時追加を確定せず、再送でも有効な配置を返す', async ({ page, request }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await page.getByRole('button', { name: /^デスク/ }).click();
  const [desk] = await saved(page);
  const response = await request.post('/api/rooms', { data: { planKey: 'studio', items: [desk] } });
  expect(response.ok()).toBe(true);
  const shared = await response.json();
  const url = `/api/rooms/${shared.id}/operations`;
  const commands = [
    { id: '椅子追加', planVersion: 0, operation: { type: 'add', item: { ...desk, id: 'second', x: 1.3, z: 0 } } },
    { id: '同時追加', planVersion: 0, operation: { type: 'add', item: { ...desk, id: 'third', x: 1.3, z: 0 } } },
  ];
  const replies = await Promise.all(commands.map(data => request.post(url, { data })));
  for (const reply of replies) expect(reply.ok()).toBe(true);
  const snapshot = await (await request.get(`/api/rooms/${shared.id}`)).json();
  expect(snapshot.items).toHaveLength(2);
  const other = snapshot.items.find(item => item.id !== desk.id);
  const update = { id: '重なる移動', planVersion: 0, operation: { type: 'update', id: other.id, patch: { x: 0 } } };
  for (let attempt = 0; attempt < 2; attempt++) {
    const rejected = await (await request.post(url, { data: update })).json();
    expect(rejected.items).toEqual(snapshot.items);
    expect(rejected.revision).toBe(snapshot.revision + 1);
    expect(rejected.appliedOperationIds.filter(id => id === update.id)).toHaveLength(1);
  }
  await openLayout(page, `/planner?room=${shared.id}`);
  await expect(page.locator('.sharing-summary')).toContainText('変更は同期済み');
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await expect(page.getByRole('button', { name: 'デスクを選択', exact: true })).toHaveCount(2);
});
