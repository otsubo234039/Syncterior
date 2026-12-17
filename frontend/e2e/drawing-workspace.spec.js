import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { test, expect } from './fixtures/test.js';
import { seedEditablePlan, editDrawing } from './fixtures/plan-edit.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(plan => { if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })); }, newDrawing());
});

const view = page => editDrawing(page).getAttribute('viewBox');
const fits = async page => {
  expect(await page.evaluate(() => ({
    horizontal: document.documentElement.scrollWidth <= innerWidth,
    vertical: document.documentElement.scrollHeight <= innerHeight,
    scroll: scrollY,
  }))).toEqual({ horizontal: true, vertical: true, scroll: 0 });
  for (const name of ['図面を保存', '図面から3Dを表示']) {
    const rect = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(rect.y + rect.height).toBeLessThanOrEqual(await page.evaluate(() => innerHeight));
  }
  const rect = await editDrawing(page).boundingBox();
  expect(rect.height).toBeGreaterThan(100);
  const navigation = await page.getByRole('group', { name: '図面の表示移動', exact: true }).boundingBox();
  expect(navigation.y + navigation.height).toBeLessThanOrEqual(rect.y);
};

test('図面と保存操作が画面内に収まり、新規作成と画像取り込みへ直接進める', async ({ page }) => {
  await page.goto('/planner'); await fits(page);
  await page.screenshot({ path: test.info().outputPath('drawing-workspace.png') });
  await expect(page.getByRole('button', { name: '表示位置を動かす' })).toHaveCount(0);
  const create = page.getByRole('button', { name: '新しい図面を作成', exact: true });
  await create.click();
  await expect(page.locator('.drawing-new').getByLabel('図面名', { exact: true })).toBeFocused();
  await page.locator('.drawing-new').getByLabel('図面名', { exact: true }).fill('新しい作図');
  await page.getByRole('button', { name: '新規作成', exact: true }).click();
  await expect(page.locator('.drawing-source-panel')).toBeHidden();
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('新しい作図');
  await fits(page);
  const image = page.getByRole('button', { name: '画像から取り込む', exact: true });
  await image.click();
  await expect(page.getByLabel('間取り画像', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(image).toBeFocused();
  await expect(page.locator('.drawing-source-panel')).toBeHidden();
  await page.setViewportSize({ width: 640, height: 480 });
  await fits(page);
  await page.screenshot({ path: test.info().outputPath('drawing-workspace-low.png') });
});

test('十字ボタンのクリック・長押し・キー操作で表示だけを移動し、解放後は止まる', async ({ page }) => {
  await seedEditablePlan(page); await page.goto('/planner');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '図面を拡大', exact: true }).click();
  const before = await view(page);
  const right = page.getByRole('button', { name: '図面の表示を右へ移動', exact: true });
  await right.click(); await expect.poll(() => view(page)).not.toBe(before);
  const clicked = await view(page);
  await right.focus(); await page.keyboard.press('Enter');
  await expect.poll(() => view(page)).not.toBe(clicked);
  const rect = await right.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  const initial = await view(page);
  await expect.poll(() => view(page)).not.toBe(initial);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const stopped = await view(page);
  await page.mouse.up();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(editDrawing(page)).toHaveAttribute('viewBox', stopped);
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '図面全体を表示', exact: true }).click();
  await expect(page.getByRole('status', { name: '図面の表示倍率', exact: true })).toHaveText('100%');
});
