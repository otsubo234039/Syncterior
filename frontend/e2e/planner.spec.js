import { addCatalogItem, openLayout, reloadLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';
import { catalog } from '../src/features/room-planner/data/catalog.js';

const furnitureCount = page => page.locator('.room-metrics > div').filter({ hasText: '家具数' }).locator('strong');

test('間取り選択欄の撤去・初期配置・寸法表示・モバイル幅のレイアウトを確認する', async ({ page }) => {
  await openLayout(page, '/planner');
  await expect(page).toHaveTitle('シンクテリア / 3Dレイアウト');
  await expect(page.getByRole('banner').getByText('シンクテリア', { exact: true })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('シンクテリア © 2026');
  await expect(page.getByRole('heading', { name: 'ワンルーム' })).toBeVisible();
  await expect(page.locator('.catalog-name small')).toHaveCount(0);
  await expect(furnitureCount(page)).toContainText('4');
  await expect(page.getByRole('region', { name: '部屋の3Dプレビュー' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '間取りを選ぶ' })).toHaveCount(0);
  await expect(page.locator('.plan-list')).toHaveCount(0);
  await expect(page.locator('.sidebar').getByRole('button', { name: /^(ワンルーム|1LDK|ファミリー)/ })).toHaveCount(0);
  await expect(page.locator('.sidebar').getByRole('heading', { name: '床・壁のテクスチャ' })).toBeVisible();
  await expect(page.locator('.width-tag')).toHaveText('5.4 m');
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

test('サイドバーを独立してスクロールできる', async ({ page }, testInfo) => {
  await openLayout(page, '/planner');
  const sidebar = page.locator('.sidebar');
  if (testInfo.project.name === 'mobile') {
    await expect(sidebar).toHaveCSS('position', 'static');
    await expect(sidebar).toHaveCSS('max-height', 'none');
    await expect(sidebar).toHaveCSS('overflow-y', 'visible');
    return;
  }

  await expect.poll(() => sidebar.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
  const bounds = await sidebar.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 200);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => sidebar.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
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
  expect(saved.surfaces).toEqual({ floor: 'carpet', wall: 'concrete', wallMode: 'ghost' });
  await reloadLayout(page);
  await expect(page.getByRole('combobox', { name: '床', exact: true })).toHaveValue('carpet');
  await expect(wallSelector).toHaveValue('concrete');
});

test('家具を追加し、選択した家具の編集・回転・削除ができる', async ({ page }) => {
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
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

test('家具の追加・色変更を取り消してやり直し、分岐した履歴を整合させる', async ({ page }) => {
  await openLayout(page, '/planner');
  const undo = page.getByRole('button', { name: '元に戻す', exact: true });
  const redo = page.getByRole('button', { name: 'やり直す', exact: true });
  const toolLabels = await page.locator('.canvas-tools button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  expect(toolLabels.slice(0, 3)).toEqual(['元に戻す', 'やり直す', '寸法表示']);
  await expect(page.locator('.canvas-tools button').nth(0)).toHaveText('');
  await expect(page.locator('.canvas-tools button').nth(1)).toHaveText('');
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();

  await addCatalogItem(page, 'デスク');
  await expect(furnitureCount(page)).toContainText('5');
  await page.getByLabel('家具の色').fill('#123456');
  await expect(page.getByLabel('家具の色')).toHaveValue('#123456');
  await undo.click();
  const afterColorUndo = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(afterColorUndo.room.items.find(item => item.type === 'desk').color).toBe(catalog.find(item => item.type === 'desk').color);
  await redo.click();
  const afterColorRedo = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(afterColorRedo.room.items.find(item => item.type === 'desk').color).toBe('#123456');
  await undo.click();
  const afterColorUndoAgain = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
  expect(afterColorUndoAgain.room.items.find(item => item.type === 'desk').color).toBe(catalog.find(item => item.type === 'desk').color);

  await undo.click();
  await expect(furnitureCount(page)).toContainText('4');
  await redo.click();
  await expect(furnitureCount(page)).toContainText('5');
  await undo.click();
  await expect(furnitureCount(page)).toContainText('4');

  await addCatalogItem(page, 'ダイニングチェア');
  await expect(redo).toBeDisabled();
  await undo.click();
  await expect(furnitureCount(page)).toContainText('4');
});

test('色変更可能な各カタログ家具で連続した色変更を一操作として元に戻してやり直す', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('syncterior.personal-room', JSON.stringify({
    version: 1, room: { planKey: 'family', items: [] },
  })));
  await openLayout(page, '/planner');
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const undo = page.getByRole('button', { name: '元に戻す', exact: true });
  const redo = page.getByRole('button', { name: 'やり直す', exact: true });

  for (const [index, item] of catalog.filter(item => !item.wallBacked).entries()) {
    await addCatalogItem(page, item.name);
    await expect(page.getByRole('heading', { name: item.name, exact: true })).toBeVisible();
    await page.getByLabel('家具の色').fill('#123456');
    await page.getByLabel('家具の色').fill('#654321');
    await undo.click();
    let room = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
    expect(room.room.items.find(furniture => furniture.type === item.type).color, `${item.name}の色が元に戻る`).toBe(item.color);

    await page.getByRole('button', { name: `${item.name}を選択 (${index + 1})`, exact: true }).click();
    await expect(page.getByLabel('家具の色')).toHaveValue(item.color);
    await redo.click();
    room = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
    expect(room.room.items.find(furniture => furniture.type === item.type).color, `${item.name}の色がやり直される`).toBe('#654321');
    await page.getByRole('button', { name: `${item.name}を選択 (${index + 1})`, exact: true }).click();
    await expect(page.getByLabel('家具の色')).toHaveValue('#654321');
  }
});

test('家具のドラッグ移動を一操作として元に戻してやり直す', async ({ page }) => {
  await openLayout(page, '/planner');
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const furniture = page.locator('.plan-furniture').first();
  const initial = await furniture.getAttribute('transform');
  const box = await furniture.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 10, { steps: 5 });
  await page.mouse.up();
  await expect(furniture).not.toHaveAttribute('transform', initial);
  const moved = await furniture.getAttribute('transform');

  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(furniture).toHaveAttribute('transform', initial);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect(furniture).toHaveAttribute('transform', moved);
});

test('家具の回転・削除と床の変更を元に戻してやり直す', async ({ page }) => {
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await page.getByLabel('前後位置 (Z)').fill('1.5');
  await page.getByLabel('左右位置 (X)').fill('0.5');
  await page.getByRole('button', { name: '90° 回転', exact: true }).click();
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const desk = page.getByRole('button', { name: 'デスクを選択', exact: true });
  await expect(desk.locator('g').first()).toHaveAttribute('transform', 'rotate(-90)');
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(desk.locator('g').first()).toHaveAttribute('transform', 'rotate(0)');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect(desk.locator('g').first()).toHaveAttribute('transform', 'rotate(-90)');
  await desk.click();
  await page.getByRole('button', { name: '選択を削除', exact: true }).click();
  await expect(furnitureCount(page)).toContainText('4');
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(furnitureCount(page)).toContainText('5');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect(furnitureCount(page)).toContainText('4');

  const floor = page.getByRole('combobox', { name: '床', exact: true });
  const originalFloor = await floor.inputValue();
  await floor.selectOption('carpet');
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(floor).toHaveValue(originalFloor);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect(floor).toHaveValue('carpet');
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
  await addCatalogItem(page, 'デスク');
  await expect(furnitureCount(page)).toContainText('5');
});

test('長方形家具を壁際で回転・数値移動しても各方向の境界に収まり中央へ戻らない', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'ダブルベッド');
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
  await addCatalogItem(page, 'デスク');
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
