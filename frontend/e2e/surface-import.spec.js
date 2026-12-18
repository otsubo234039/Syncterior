import { test, expect } from './fixtures/test.js';
import { editablePlan } from './fixtures/plan-edit.js';
import { enterDrawing, enterLayout, reloadPlanner } from './fixtures/workspace.js';
import { textureImage, storedTextureCount } from './fixtures/surface-image.js';

const plan = { ...editablePlan, annotations: { rooms: [{ id: 'living', name: '居間', points: [[0,0],[4,0],[4,6],[0,6]] }], dimensions: [] } };
const controls = page => page.getByRole('group', { name: '床・壁のテクスチャ', exact: true });
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));
async function openControls(page) {
  await enterDrawing(page);
  const panel = page.locator('.drawing-surface-panel');
  if (!await panel.evaluate(node => node.open)) await panel.locator(':scope > summary').click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(plan => { if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })); }, plan);
});

test('画像を全体の床と部屋の壁の素材にして参照だけを保存し、再読込・Undo・Redoで復元する', async ({ page }) => {
  await page.goto(`/planner?layout=${test.info().project.name === 'mobile' ? 'mobile' : 'desktop'}`); await openControls(page);
  const image = await textureImage(page);
  await controls(page).getByLabel('床の画像を取り込む', { exact: true }).setInputFiles(image);
  await expect(controls(page).getByRole('status')).toHaveText('素材を取り込みました。');
  const first = await saved(page), id = first.surfaces.floor;
  expect(id).toMatch(/^texture-[a-f0-9]{64}$/);
  expect(first.surfaces.textures[id].name).toBe('持込素材');
  expect(first.room.customPlan).toEqual(plan);
  expect(JSON.stringify(first)).not.toContain('data:image');
  expect(await storedTextureCount(page)).toBe(1);
  await controls(page).getByRole('combobox', { name: '適用先', exact: true }).selectOption('living');
  await controls(page).getByLabel('壁の画像を取り込む', { exact: true }).setInputFiles(image);
  await expect.poll(async () => (await saved(page)).surfaces.rooms?.living?.wall).toBe(id);
  expect((await saved(page)).surfaces.wall).toBe('white');
  expect(await storedTextureCount(page)).toBe(1);
  await enterLayout(page);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect.poll(async () => (await saved(page)).surfaces.rooms ?? null).toBeNull();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect.poll(async () => (await saved(page)).surfaces.rooms?.living?.wall).toBe(id);
  await reloadPlanner(page); await openControls(page);
  await expect(controls(page).getByRole('combobox', { name: '床', exact: true })).toHaveValue(id);
  await controls(page).getByRole('combobox', { name: '適用先', exact: true }).selectOption('living');
  await expect(controls(page).getByRole('combobox', { name: '壁', exact: true })).toHaveValue(id);
  await expect(controls(page).getByRole('alert')).toHaveCount(0);
});

test('不正な画像を拒否し、保存を拒否された画像も画面内では適用できる', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, get: () => { throw new Error('保存拒否'); } }));
  await page.goto(`/planner?layout=${test.info().project.name === 'mobile' ? 'mobile' : 'desktop'}`); await openControls(page);
  await controls(page).getByLabel('床の画像を取り込む', { exact: true }).setInputFiles({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await expect(controls(page).getByRole('alert')).toContainText('JPEG・PNG・WebP');
  expect(await saved(page)).toBeNull();
  await controls(page).getByLabel('床の画像を取り込む', { exact: true }).setInputFiles(await textureImage(page));
  await expect(controls(page).getByRole('alert')).toContainText('この画面では使えます');
  const id = (await saved(page)).surfaces.floor;
  await expect(controls(page).getByRole('combobox', { name: '床', exact: true })).toHaveValue(id);
  await reloadPlanner(page); await openControls(page);
  await expect(controls(page).getByRole('alert')).toContainText('保存した素材を読み込めません');
  await controls(page).getByRole('combobox', { name: '床', exact: true }).selectOption('natural');
  expect((await saved(page)).surfaces.floor).toBe('natural');
  // 同じ画像・同じ名前の再取り込みでも、欠落した参照の再読み込みを行う。
  await controls(page).getByLabel('床の画像を取り込む', { exact: true }).setInputFiles(await textureImage(page));
  await expect(controls(page).getByRole('alert')).toContainText('この画面では使えます');
  expect((await saved(page)).surfaces.floor).toBe(id);
});

test('読込中に取消やモード切替をすると遅延した画像を適用せず再度取り込める', async ({ page }) => {
  await page.addInitScript(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (...args) => {
      const bitmap = await decode(...args);
      await new Promise(resolve => { window.finishTextureDecode = resolve; });
      return bitmap;
    };
  });
  await page.goto(`/planner?layout=${test.info().project.name === 'mobile' ? 'mobile' : 'desktop'}`); await openControls(page);
  const image = await textureImage(page);
  const start = async () => {
    await controls(page).getByLabel('床の画像を取り込む', { exact: true }).setInputFiles(image);
    await expect.poll(() => page.evaluate(() => typeof window.finishTextureDecode)).toBe('function');
  };
  await start();
  await controls(page).getByRole('button', { name: '素材の取り込みを中止', exact: true }).first().click();
  await page.evaluate(() => { window.finishTextureDecode(); delete window.finishTextureDecode; });
  await expect(controls(page).getByLabel('床の画像を取り込む', { exact: true })).toBeEnabled();
  expect(await saved(page)).toBeNull();
  await start(); await enterLayout(page);
  await page.evaluate(() => { window.finishTextureDecode(); delete window.finishTextureDecode; });
  await expect(controls(page).getByLabel('床の画像を取り込む', { exact: true })).toBeEnabled();
  expect(await saved(page)).toBeNull();
});
