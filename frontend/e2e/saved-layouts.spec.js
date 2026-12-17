import { acceptChange, generateDrawing, addCatalogItem, openLayout, reloadLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';

const KEY = 'syncterior.saved-layouts';
async function saveAs(page, name) {
  await page.getByRole('button', { name: '名前を付けて配置を保存', exact: true }).click();
  await page.getByLabel('配置の名前', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'この名前で保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: `「${name}」を保存しました。` })).toBeVisible();
}

test('名前付き配置を複数保存し2Dプレビューから家具の位置・回転・色と床壁を復元する', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '名前付き保存はPC版だけの操作です');
  await startWithEmptyRoom(page);
  await openLayout(page);
  await addCatalogItem(page, 'デスク');
  await page.getByLabel('左右位置 (X)').fill('1');
  await page.getByLabel('家具の色').fill('#123456');
  await page.getByRole('button', { name: '90° 回転' }).click();
  await page.getByRole('combobox', { name: '床', exact: true }).selectOption('carpet');
  await page.getByRole('combobox', { name: '壁', exact: true }).selectOption('gray');
  await saveAs(page, '作業部屋 A');
  await page.getByRole('button', { name: '選択を削除' }).click();
  await saveAs(page, '家具なし B');
  await reloadLayout(page);
  await page.getByRole('button', { name: '保存した配置を読み込む', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const preview = dialog.getByRole('img', { name: '作業部屋 Aの2Dプレビュー' });
  await expect(preview).toBeVisible();
  await expect(preview.locator('.plan-furniture')).toHaveAttribute('transform', 'translate(1 0)');
  await expect(preview.locator('.plan-furniture > g')).toHaveAttribute('transform', 'rotate(-90)');
  await expect(preview.getByRole('button')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '選択した配置を読み込む' })).toBeDisabled();
  await page.screenshot({ path: `/tmp/saved-layouts-${testInfo.project.name}.png` });
  await dialog.getByRole('radio', { name: /作業部屋 A/ }).check();
  await dialog.getByRole('button', { name: '選択した配置を読み込む' }).click();
  await acceptChange(page, '配置を置き換えて読み込む');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: '「作業部屋 A」を読み込みました。' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: '床', exact: true })).toHaveValue('carpet');
  await expect(page.getByRole('combobox', { name: '壁', exact: true })).toHaveValue('gray');
  await page.getByRole('button', { name: 'デスクを選択 (1)', exact: true }).click();
  await expect(page.getByLabel('左右位置 (X)')).toHaveValue('1.0');
  await expect(page.getByLabel('家具の色')).toHaveValue('#123456');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.items[0].rot)).toBeCloseTo(Math.PI / 2);
  await reloadLayout(page);
  await expect(page.getByRole('button', { name: 'デスクを選択 (1)', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('ワンルーム');
});

test('空の一覧と空白の名前を扱い、閉じる・Escでは現在の配置を変えない', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '名前付き保存はPC版だけの操作です');
  await openLayout(page);
  await page.getByRole('button', { name: '保存した配置を読み込む', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('保存した配置はありません');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: '名前を付けて配置を保存', exact: true }).click();
  await page.getByLabel('配置の名前', { exact: true }).fill('   ');
  await expect(page.getByRole('button', { name: 'この名前で保存', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBeNull();
});

test('保存領域の拒否と一覧の破損を案内し、再試行できる', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '名前付き保存はPC版だけの操作です');
  await page.addInitScript(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && !window.__allowNamedStorage) throw new DOMException('拒否', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, KEY);
  await openLayout(page);
  await page.getByRole('button', { name: '名前を付けて配置を保存', exact: true }).click();
  await page.getByLabel('配置の名前', { exact: true }).fill('再試行');
  await page.getByRole('button', { name: 'この名前で保存', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('保存領域を利用できません');
  await page.evaluate(() => { window.__allowNamedStorage = true; });
  await page.getByRole('button', { name: 'この名前で保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const valid = await page.evaluate(key => localStorage.getItem(key), KEY);
  await page.evaluate(key => localStorage.setItem(key, '{broken'), KEY);
  await page.getByRole('button', { name: '保存した配置を読み込む', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await page.evaluate(({ key, valid }) => localStorage.setItem(key, valid), { key: KEY, valid });
  await page.getByRole('button', { name: '一覧を再読み込み' }).click();
  await expect(page.getByRole('img', { name: '再試行の2Dプレビュー' })).toBeVisible();
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
});

test('一覧表示後に保存データが不正になると現在の配置を維持する', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '名前付き保存はPC版だけの操作です');
  await openLayout(page);
  await saveAs(page, '元の配置');
  await page.getByRole('button', { name: '保存した配置を読み込む', exact: true }).click();
  await page.getByRole('radio', { name: /元の配置/ }).check();
  const before = await page.evaluate(() => localStorage.getItem('syncterior.personal-room'));
  await page.evaluate(key => {
    const data = JSON.parse(localStorage.getItem(key));
    data.layouts[0].document.room.items[0].x = 100;
    localStorage.setItem(key, JSON.stringify(data));
  }, KEY);
  await page.getByRole('button', { name: '選択した配置を読み込む' }).click();
  await acceptChange(page, '配置を置き換えて読み込む');
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('syncterior.personal-room'))).toBe(before);
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
});

test('図面の形状を含む配置を復元し、図面の再反映でも家具を維持する', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '名前付き保存はPC版だけの操作です');
  await page.addInitScript(() => localStorage.setItem('syncterior.personal-room', JSON.stringify({
    version: 2,
    room: {
      planKey: 'custom', items: [], customPlan: {
        version: 1, name: '保存用の部屋', w: 6, d: 5, h: 2.5,
        wallThickness: .1, floors: [{ id: 'floor', kind: 'room', points: [[0, 0], [6, 0], [6, 5], [0, 5]] }], walls: []
      }
    }
  })));
  await openLayout(page);
  await addCatalogItem(page, 'デスク');
  await saveAs(page, '図面の配置');
  await page.getByRole('button', { name: '保存した配置を読み込む', exact: true }).click();
  await expect(page.getByRole('img', { name: '図面の配置の2Dプレビュー' }).locator('polygon')).toHaveCount(1);
  await page.getByRole('radio', { name: /図面の配置/ }).check();
  await page.getByRole('button', { name: '選択した配置を読み込む' }).click();
  await acceptChange(page, '配置を置き換えて読み込む');
  await expect(page.getByRole('heading', { name: '保存用の部屋', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('保存用の部屋');
  await generateDrawing(page);
  await expect(page.getByRole('button', { name: 'デスクを選択 (1)', exact: true })).toBeVisible();
});
