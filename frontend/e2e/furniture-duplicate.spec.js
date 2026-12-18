import { test, expect } from './fixtures/test.js';
import { addCatalogItem, openLayout, reloadLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { plans } from '../src/features/room-planner/data/plans.js';

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.items);

for (const layout of ['desktop', 'mobile']) {
  test(`${layout === 'desktop' ? 'PC版' : 'スマホ版'}で家具の設定を複製し、保存・履歴・独立した編集と削除を扱う`, async ({ page }) => {
    await startWithEmptyRoom(page);
    await openLayout(page, `/planner?layout=${layout}`);
    await page.getByRole('button', { name: '平面図', exact: true }).click();
    const chairs = page.getByLabel('部屋の平面図', { exact: true })
      .getByRole('button', { name: 'ダイニングチェアを選択', exact: true });
    await addCatalogItem(page, 'ダイニングチェア');
    await page.getByLabel('家具の幅 (W)', { exact: true }).fill('0.6');
    await page.getByLabel('家具の色', { exact: true }).fill('#123456');
    await page.getByRole('button', { name: '90° 回転' }).click();
    const [source] = await saved(page);
    await page.getByRole('button', { name: '家具を複製', exact: true }).click();
    await expect.poll(async () => (await saved(page)).length).toBe(2);
    const [, copy] = await saved(page);
    expect(copy.id).not.toBe(source.id);
    for (const key of ['type', 'name', 'w', 'd', 'h', 'color', 'rot']) expect(copy[key]).toBe(source[key]);
    // スマホ版は家具一覧を表示しないため、両版にある平面図で複製先の選択を確認する。
    await expect(chairs).toHaveCount(2);
    await expect(chairs.nth(1)).toHaveAttribute('transform', `translate(${copy.x} ${copy.z})`);
    await expect(chairs.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(chairs.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: '元に戻す', exact: true }).click();
    await expect.poll(async () => (await saved(page)).length).toBe(1);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click();
    await expect.poll(async () => (await saved(page)).length).toBe(2);
    await expect(chairs).toHaveCount(2);
    await chairs.nth(0).focus(); await chairs.nth(0).press('Enter');
    await expect(chairs.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('家具の色', { exact: true }).fill('#ffffff');
    expect((await saved(page))[1]).toEqual(copy);
    await page.getByRole('button', { name: '選択を削除', exact: true }).click();
    await expect.poll(() => saved(page)).toEqual([copy]);
    await reloadLayout(page);
    expect(await saved(page)).toEqual([copy]);
    await page.getByRole('button', { name: '平面図', exact: true }).click();
    await expect(chairs).toHaveCount(1);
    await expect(chairs.nth(0)).toHaveAttribute('transform', `translate(${copy.x} ${copy.z})`);
  });
}

test('家具上限で複製ボタンを無効にし、配置できない場合は家具と選択を維持する', async ({ page }) => {
  const item = { id: 'source', type: 'table', name: 'テーブル', w: plans.studio.w, d: plans.studio.d,
    h: .7, x: 0, z: 0, rot: 0, color: '#123456' };
  await page.addInitScript(item => {
    if (!localStorage.getItem('syncterior.personal-room')) localStorage.setItem('syncterior.personal-room',
      JSON.stringify({ version: 1, room: { planKey: 'studio', items: [item] } }));
  }, item);
  await openLayout(page);
  await page.getByRole('button', { name: 'テーブルを選択 (1)', exact: true }).click();
  await page.getByRole('button', { name: '家具を複製', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('家具を複製できません');
  expect(await saved(page)).toEqual([item]);
  await expect(page.getByRole('button', { name: 'テーブルを選択 (1)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(item => localStorage.setItem('syncterior.personal-room', JSON.stringify({ version: 1,
    room: { planKey: 'studio', items: Array.from({ length: 200 }, (_, i) => ({ ...item,
      id: `rug-${i}`, type: 'rug', name: 'ラグ', flat: true, w: .5, d: .5, h: .01 })) } })), item);
  await reloadLayout(page);
  await page.getByRole('button', { name: 'ラグを選択 (1)', exact: true }).click();
  await expect(page.getByRole('button', { name: '家具を複製', exact: true })).toBeDisabled();
  expect(await saved(page)).toHaveLength(200);
});

test('複製を既存の追加操作で共有し、別画面へ反映して元家具と独立して編集できる', async ({ page, guestPage, request }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, 'ダイニングチェア');
  await page.getByLabel('家具の色', { exact: true }).fill('#123456');
  const [source] = await saved(page);
  const response = await request.post('/api/rooms', { data: { planKey: 'studio', items: [source] } });
  expect(response.ok()).toBe(true);
  const shared = await response.json();
  await openLayout(page, `/planner?room=${shared.id}`);
  await openLayout(guestPage, `/planner?room=${shared.id}`);
  await expect(page.locator('.sharing-summary')).toContainText('変更は同期済み');
  await page.getByRole('button', { name: 'ダイニングチェアを選択 (1)', exact: true }).click();
  await page.getByRole('button', { name: '家具を複製', exact: true }).click();
  const snapshot = async () => (await request.get(`/api/rooms/${shared.id}`)).json();
  await expect.poll(async () => (await snapshot()).items.length).toBe(2);
  await expect(guestPage.getByRole('button', { name: /ダイニングチェアを選択 \(\d+\)/ })).toHaveCount(2);
  const copied = (await snapshot()).items[1];
  expect(copied.color).toBe(source.color);
  expect(copied.id).not.toBe(source.id);
  await page.getByLabel('家具の色', { exact: true }).fill('#abcdef');
  await expect.poll(async () => (await snapshot()).items[1].color).toBe('#abcdef');
  expect((await snapshot()).items[0]).toEqual(source);
  await guestPage.getByRole('button', { name: 'ダイニングチェアを選択 (2)', exact: true }).click();
  await expect(guestPage.getByLabel('家具の色', { exact: true })).toHaveValue('#abcdef');
  await guestPage.goto('about:blank');
  await expect(page.locator('.sharing-summary')).toContainText('1人が参加中');
});
