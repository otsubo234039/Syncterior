import { initialFurniture } from '../../src/features/room-planner/utils/furniture.js';
import { expect } from './test.js';
import { catalog } from '../../src/features/room-planner/data/catalog.js';

// 家具カタログはカテゴリタブで絞り込まれるため、追加前に該当タブを開く。
export async function addCatalogItem(page, name) {
  const entry = catalog.find(item => item.name.startsWith(name));
  if (!entry) throw new Error(`カタログに「${name}」がありません`);
  await page.getByRole('tab', { name: entry.category, exact: true }).click();
  await page.locator('.catalog').getByRole('button', { name: new RegExp(`^${entry.name}`) }).click();
}

export async function enterLayout(page) {
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
}
export async function openLayout(page, url = '/planner') {
  await page.goto(url); await enterLayout(page);
}
export async function reloadLayout(page) {
  await page.reload(); await enterLayout(page);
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
  await page.getByRole('button', { name: '図面から3Dを表示', exact: true }).click();
}
export async function convertAndPreview(page) {
  await page.getByRole('button', { name: '図面へ変換', exact: true }).click();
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

// 廃止したプリセット選択UIを使わず、旧保存データの復元を準備する。
export async function seedPersonalPreset(page, planKey) {
  const document = { version: 1, room: { planKey, items: initialFurniture(planKey) } };
  await page.goto('/planner');
  await page.evaluate(document => {
    localStorage.setItem('syncterior.personal-room', JSON.stringify(document));
  }, document);
}
