import { openLayout, reloadLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';

const furnitureCount = page => page.locator('.room-metrics > div').filter({ hasText: '家具数' }).locator('strong');

test('初期配置・間取り切り替え・寸法表示・モバイル幅のレイアウトを確認する', async ({ page }) => {
  await openLayout(page, '/planner');
  await expect(page).toHaveTitle('シンクテリア / 3Dレイアウト');
  await expect(page.getByRole('banner').getByText('シンクテリア', { exact: true })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('シンクテリア © 2026');
  await expect(page.getByRole('heading', { name: 'ワンルーム' })).toBeVisible();
  await expect(furnitureCount(page)).toContainText('4');
  await expect(page.getByRole('region', { name: '部屋の3Dプレビュー' })).toBeVisible();
  await page.getByRole('button', { name: /^1LDK/ }).click();
  await expect(page.getByRole('heading', { name: '1LDK' })).toBeVisible();
  await expect(page.locator('.width-tag')).toHaveText('7.2 m');
  const dimensions = page.getByRole('button', { name: '寸法表示', exact: true });
  await dimensions.click();
  await expect(dimensions).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.dimension-tag')).toHaveCount(0);
  await dimensions.click();
  await expect(page.locator('.dimension-tag')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('サイドバーの家具一覧から配置中の家具を選択できる', async ({ page }) => {
  await openLayout(page, '/planner');
  const list = page.getByRole('region', { name: '配置中の家具' });
  await expect(list.getByRole('listitem')).toHaveCount(4);
  const card = list.locator('.placed-furniture-card').filter({ hasText: '2人掛けソファ' });
  const sofa = card.getByRole('button', { name: '2人掛けソファを選択 (1)' });
  const size = card.locator('.placed-furniture-size');
  const deleteButton = card.getByRole('button', { name: '2人掛けソファを削除 (1)' });
  await expect(size).toBeVisible();
  await expect(deleteButton).toBeVisible();
  const [sizeBox, deleteBox] = await Promise.all([size.boundingBox(), deleteButton.boundingBox()]);
  expect(deleteBox.x).toBeGreaterThan(sizeBox.x + sizeBox.width);
  await expect(sofa).toHaveAttribute('aria-pressed', 'false');
  await sofa.click();
  await expect(sofa).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toHaveClass(/selected/);
  await expect(page.getByRole('heading', { name: '2人掛けソファ', exact: true })).toBeVisible();
  await deleteButton.click();
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(furnitureCount(page)).toContainText('3');
  await expect(page.getByRole('heading', { name: '家具を選択してください' })).toBeVisible();
});

test('マス目表示を寸法表示の横のボタンでオン・オフできる', async ({ page }) => {
  await openLayout(page, '/planner');
  const grid = page.getByRole('button', { name: 'マス目表示', exact: true });
  await expect(grid).toHaveAttribute('aria-pressed', 'true');
  await grid.click();
  await expect(grid).toHaveAttribute('aria-pressed', 'false');
  await grid.click();
  await expect(grid).toHaveAttribute('aria-pressed', 'true');
});

test('床・壁のテクスチャを個人保存して再読み込み時に復元する', async ({ page }) => {
  await openLayout(page, '/planner');
  await expect(page.getByRole('group', { name: '床・壁のテクスチャ' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="oak"]')).toHaveText('ホワイトウッド');
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="natural"]')).toHaveText('ナチュラルウッド');
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="dark"]')).toHaveText('ダークウッド');
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="tatami"]')).toHaveText('畳');
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="whiteTile"]')).toHaveText('白タイル');
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="concrete"]')).toHaveText('コンクリート');
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="carpet"]')).toHaveText('カーペット');
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="wood"]')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '床', exact: true }).locator('option[value="stone"]')).toHaveCount(0);
  const wallSelector = page.getByRole('combobox', { name: '壁', exact: true });
  for (const [value, name] of [
    ['white', 'ホワイト'],
    ['beige', 'ベージュ'],
    ['gray', 'グレー'],
    ['whiteWood', 'ホワイトウッド'],
    ['naturalWood', 'ナチュラルウッド'],
    ['darkWood', 'ダークウッド'],
    ['concrete', 'コンクリート'],
  ]) await expect(wallSelector.locator(`option[value="${value}"]`)).toHaveText(name);
  await expect(wallSelector.locator('option[value="sage"]')).toHaveCount(0);
  await page.getByRole('combobox', { name: '床', exact: true }).selectOption('carpet');
  await wallSelector.selectOption('concrete');
  await expect(page.getByRole('region', { name: '個人配置の保存' })).toContainText('テクスチャ');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(saved.surfaces).toEqual({ floor: 'carpet', wall: 'concrete' });
  await reloadLayout(page);
  await expect(page.getByRole('combobox', { name: '床', exact: true })).toHaveValue('carpet');
  await expect(wallSelector).toHaveValue('concrete');
});

test('家具を追加し、選択した家具の編集・回転・削除ができる', async ({ page }) => {
  await openLayout(page, '/planner');
  await page.getByRole('button', { name: /^デスク/ }).click();
  await expect(furnitureCount(page)).toContainText('5');
  await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
  // 追加位置から先に空いている手前側へ移して、既存家具との重なりを避ける。
  await page.getByLabel('前後位置 (Z)').fill('1.5');
  await page.getByLabel('左右位置 (X)').fill('0.5');
  await expect(page.getByLabel('左右位置 (X)')).toHaveValue('0.5');
  await expect(page.getByLabel('前後位置 (Z)')).toHaveValue('1.5');
  await page.getByLabel('家具の幅 (W)').fill('0.9');
  await page.getByLabel('家具の奥行 (D)').fill('0.45');
  await page.getByLabel('家具の高さ (H)').fill('0.8');
  await expect(page.getByLabel('家具の幅 (W)')).toHaveValue('0.90');
  await expect(page.getByLabel('家具の奥行 (D)')).toHaveValue('0.45');
  await expect(page.getByLabel('家具の高さ (H)')).toHaveValue('0.8');
  await page.getByLabel('家具の色').fill('#123456');
  await expect(page.getByLabel('家具の色')).toHaveValue('#123456');
  await page.getByRole('button', { name: '90° 回転' }).click();
  await page.getByRole('button', { name: '選択を削除', exact: true }).click();
  await expect(furnitureCount(page)).toContainText('4');
  await expect(page.getByRole('heading', { name: '家具を選択してください' })).toBeVisible();
  await expect(page.getByRole('button', { name: '選択を削除', exact: true })).toBeDisabled();
});

test('共有API未設定でも共有リンク作成ボタンを押せて、何も起きずに閉じられる', async ({ page }) => {
  await openLayout(page, 'http://127.0.0.1:4174/planner');
  await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const createButton = dialog.getByRole('button', { name: '共有リンクを作成', exact: true });
  await expect(createButton).toBeEnabled();
  await createButton.click();
  await expect(createButton).toBeEnabled();
  await expect(dialog).toBeVisible();
  await expect(page.locator('.sharing-notice')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: /^デスク/ }).click();
  await expect(furnitureCount(page)).toContainText('5');
});

test('長方形家具を壁際で回転・数値移動しても各方向の境界に収まり中央へ戻らない', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/planner');
  await page.getByRole('button', { name: /^ダブルベッド/ }).click();
  const x = page.getByLabel('左右位置 (X)');
  const z = page.getByLabel('前後位置 (Z)');
  await x.fill('99');
  await z.fill('99');
  await expect(x).toHaveValue('2.0');
  await expect(z).toHaveValue('1.1');
  for (const [maxX, maxZ, sign] of [[1.7, 1.4, 1], [2, 1.1, 1], [1.7, 1.4, -1], [2, 1.1, -1]]) {
    await page.getByRole('button', { name: '90° 回転' }).click();
    await expect(x).not.toHaveValue('0.0');
    await expect(z).not.toHaveValue('0.0');
    await x.fill(String(sign * 99));
    await z.fill(String(sign * 99));
    await expect(x).toHaveValue((sign * maxX).toFixed(1));
    await expect(z).toHaveValue((sign * maxZ).toFixed(1));
  }
});

test('サイズ変更の拒否後も同じ位置を入力でき、寸法を保存・復元できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await page.getByRole('button', { name: /^デスク/ }).click();
  const width = page.getByLabel('家具の幅 (W)');
  await width.fill('0.9');
  await page.getByLabel('家具の高さ (H)').fill('0.8');
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.items[0]);
  await expect.poll(async () => (await saved()).w).toBe(0.9);
  const before = await saved();
  await width.fill('20');
  await expect(page.getByRole('alert')).toContainText('家具のサイズを変更できません');
  expect(await saved()).toEqual(before);
  const x = page.getByLabel('左右位置 (X)');
  // 表示と異なる表記で同じ数値を入力し、Reactの変更イベントを発生させる。
  await x.fill(before.x.toFixed(2));
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  expect(await saved()).toEqual(before);
});
