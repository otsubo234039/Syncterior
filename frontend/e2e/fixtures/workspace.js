import { expect } from './test.js';
import { catalog } from '../../src/features/room-planner/data/catalog.js';

// 家具カタログはカテゴリタブで絞り込まれるため、追加前に該当タブを開く。
export async function addCatalogItem(page, name) {
  const entry = catalog.find(item => item.name === name) ?? catalog.find(item => item.name.startsWith(name));
  if (!entry) throw new Error(`カタログに「${name}」がありません`);
  await page.getByRole('tab', { name: entry.category, exact: true }).click();
  await page.locator('.catalog').getByRole('button', { name: `${entry.name} ＋`, exact: true }).click();
}

export async function enterLayout(page) {
  const layoutButton = page.getByRole('button', { name: '3D・家具配置', exact: true });
  if (!await layoutButton.isVisible()) {
    const mobileMenu = page.locator('.mobile-menu-toggle');
    if (await mobileMenu.count()) await mobileMenu.click();
  }
  await layoutButton.click();
  await finishDrawingPreview(page);
}
// スマホ版は家具配置から始まるため、図面を使うテストは入口を明示する。
export async function enterDrawing(page) {
  const button = page.getByRole('button', { name: '図面モード', exact: true });
  const menu = page.locator('.mobile-menu-toggle');
  await expect(button.or(menu).first()).toBeVisible();
  if (!await button.isVisible()) await menu.click();
  await button.click();
  await expect(page.getByRole('region', { name: '図面の編集', exact: true })).toBeVisible();
}
export async function acceptChange(page, name) {
  const dialog = page.locator('.change-confirmation');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
export async function finishDrawingPreview(page) {
  const dialog = page.locator('.change-confirmation');
  const result = page.locator('.room-planner.layout-workspace, .mobile-room-planner:not(.is-drawing-mode), .drawing-notice [role="alert"]');
  await expect(dialog.or(result).first()).toBeVisible();
  if (await dialog.isVisible()) await acceptChange(page, '取り込みを中止して移動');
}
export async function generateDrawing(page) {
  await page.getByRole('button', { name: '図面から3Dを表示', exact: true }).click();
  await finishDrawingPreview(page);
}
export async function openLayout(page, url = '/planner') {
  await page.goto(url); await enterLayout(page);
}
export async function reloadLayout(page) {
  await reloadPlanner(page); await enterLayout(page);
}
// 再読み込み後の復元を検証するケースでは、下絵などを失う標準確認を承認する。
export async function reloadPlanner(page) {
  const acceptUnload = dialog => {
    if (dialog.type() === 'beforeunload') void dialog.accept();
  };
  page.on('dialog', acceptUnload);
  try { await page.reload(); } finally { page.off('dialog', acceptUnload); }
}
export async function openDrawingTools(page) {
  const tools = page.locator('.drawing-source-tools');
  if (!await tools.evaluate(node => node.open)) await tools.locator(':scope > summary').click();
}
export async function openImageImport(page) {
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await openDrawingTools(page);
  const panel = page.locator('.floor-import');
  if (!await panel.evaluate(node => node.open)) await panel.locator(':scope > summary').click();
}
export async function previewDrawing(page) {
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await generateDrawing(page);
}
export async function finishDrawingReplacement(page) {
  const dialog = page.locator('.change-confirmation');
  await expect(dialog.or(page.locator('.drawing-source-tools:not([open])')).first()).toBeVisible();
  if (await dialog.isVisible()) await acceptChange(page, '図面を置き換える');
}
export async function convertAndPreview(page) {
  await page.getByRole('button', { name: '図面へ変換', exact: true }).click();
  await finishDrawingReplacement(page);
  await expect(page.getByRole('region', { name: '図面の編集', exact: true })).toBeVisible();
  await previewDrawing(page);
}

export async function startWithEmptyRoom(page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('syncterior.personal-room')) {
      localStorage.setItem('syncterior.personal-room', JSON.stringify({
        version: 1, room: { planKey: 'studio', items: [] },
      }));
    }
  });
}
