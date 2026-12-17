import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { test, expect } from './fixtures/test.js';
import { enterLayout, openImageImport, finishDrawingReplacement } from './fixtures/workspace.js';
import { analyzeSelectedImage, dragImageCrop, observeImageAnalysis, syntheticCropImage } from './fixtures/image-crop.js';
import { editablePlan, pickEditPoint } from './fixtures/plan-edit.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(plan => { if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })); }, newDrawing());
});

test('既定は画像全体を従来どおり自動解析し、範囲変更では元画像から切り出す', async ({ page, isMobile }, testInfo) => {
  await observeImageAnalysis(page); await page.goto('/planner'); await openImageImport(page);
  await expect(page.getByRole('combobox', { name: '解析範囲', exact: true })).toHaveValue('all');
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: '範囲.png', mimeType: 'image/png', buffer: await syntheticCropImage(page) });
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  expect(await page.evaluate(() => window.imageAnalyses.map(({width,height}) => [width,height]))).toEqual([[1024,512]]);
  await page.getByRole('button', { name: '解析範囲を変更', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '選択範囲：2000 × 1000 px' })).toBeVisible();
  await dragImageCrop(page, [.1,.1], [.5,.97], isMobile);
  const selectionStatus = page.getByRole('status').filter({ hasText: '選択範囲：' });
  const selectedSize = (await selectionStatus.textContent()).match(/選択範囲：(\d+) × (\d+) px/).slice(1).map(Number);
  // ブラウザのポインター座標の量子化は元画像換算で2pxまで。表示した範囲と入力画素は完全一致させる。
  expect(Math.abs(selectedSize[0]-800)).toBeLessThanOrEqual(2);
  expect(Math.abs(selectedSize[1]-870)).toBeLessThanOrEqual(2);
  await page.screenshot({ path: testInfo.outputPath('解析範囲.png') });
  await analyzeSelectedImage(page);
  const analyses = await page.evaluate(() => window.imageAnalyses.map(({width,height}) => [width,height]));
  expect(analyses).toHaveLength(2);
  expect(analyses[1]).toEqual(selectedSize);
  const image = await page.locator('.floor-drawing image').getAttribute('href');
  const size = await page.evaluate(async url => { const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const size = [bitmap.width,bitmap.height]; bitmap.close(); return size; }, image);
  expect(size).toEqual(analyses[1]);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('syncterior.drawing'))).plan.walls).toEqual([]);
  await page.getByRole('button', { name: '図面へ変換', exact: true }).click();
  await finishDrawingReplacement(page);
  await expect(page.getByRole('group', { name: '下絵と間取りの編集図', exact: true }).locator('image')).toHaveAttribute('href', image);
});

test('解析前の範囲は全体から始まり、小さすぎる選択を拒否し、キー操作・取消・モード移動で保護する', async ({ page, isMobile }) => {
  await observeImageAnalysis(page); await page.goto('/planner'); await openImageImport(page);
  await page.getByRole('combobox', { name: '解析範囲', exact: true }).selectOption('area');
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: '指定.png', mimeType: 'image/png', buffer: await syntheticCropImage(page) });
  const selection = page.getByRole('group', { name: '解析範囲の選択図', exact: true });
  await expect(selection).toBeVisible();
  expect(await page.evaluate(() => window.imageAnalyses)).toEqual([]);
  await dragImageCrop(page, [.5,.5], [.505,.505], isMobile);
  await expect(page.getByRole('button', { name: '選択範囲を解析', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '画像全体を選択', exact: true }).click();
  await dragImageCrop(page,[.3,.3],[.6,.7],isMobile,true);
  await expect(page.getByRole('status').filter({ hasText: '選択範囲：2000 × 1000 px' })).toBeVisible();
  const corner = page.getByRole('button', { name: '解析範囲の右下', exact: true });
  await corner.focus(); await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.getByRole('status').filter({ hasText: '選択範囲：1960 × 1000 px' })).toBeVisible();
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await expect(page.locator('.change-confirmation')).toContainText('取り込みを中止');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('status').filter({ hasText: '選択範囲：1960 × 1000 px' })).toBeVisible();
  await page.getByRole('button', { name: '範囲指定をキャンセル', exact: true }).click();
  await expect(selection).toHaveCount(0);
  await enterLayout(page);
  expect(await page.evaluate(() => window.imageAnalyses)).toEqual([]);
});

test('範囲の解析中は現在の図面と履歴を保ち、図面への変換を取り消せる', async ({ page }) => {
  await page.goto('/planner');
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1,1]); await pickEditPoint(page, [7,1]);
  await openImageImport(page);
  await page.getByRole('combobox', { name: '解析範囲', exact: true }).selectOption('area');
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: '変更.png', mimeType: 'image/png', buffer: await syntheticCropImage(page) });
  await analyzeSelectedImage(page);
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: '図面へ変換', exact: true }).click();
  await expect(page.locator('.change-confirmation')).toContainText('未保存の図面');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeEnabled();
});

test('範囲指定中のモード移動を取り消すと範囲と離脱警告を保持する', async ({ page }) => {
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing',JSON.stringify({ version: 1,plan,drawingId: 'crop-origin' })),editablePlan);
  await page.goto('/planner'); await openImageImport(page);
  await page.getByRole('combobox', { name: '解析範囲', exact: true }).selectOption('area');
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: '保持.png',mimeType: 'image/png',buffer: await syntheticCropImage(page) });
  await page.getByRole('button', { name: '3D・家具配置',exact: true }).click();
  await expect(page.locator('.change-confirmation')).toContainText('取り込みを中止');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: '解析範囲の選択図',exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'ログイン',exact: true }).click();
  await expect(page.locator('.change-confirmation')).toContainText('未保存の図面・取り込み中');
  await page.keyboard.press('Escape');
});

test('範囲選択中に壊れた別画像を選んでも元の範囲を保持して解析を再開できる', async ({ page }) => {
  await page.goto('/planner'); await openImageImport(page);
  await page.getByRole('combobox', { name: '解析範囲',exact: true }).selectOption('area');
  const input = page.getByLabel('間取り画像', { exact: true });
  await input.setInputFiles({ name: '元画像.png',mimeType: 'image/png',buffer: await syntheticCropImage(page) });
  await expect(page.getByRole('group', { name: '解析範囲の選択図',exact: true })).toBeVisible();
  await input.setInputFiles({ name: '壊れた画像.png',mimeType: 'image/png',buffer: Buffer.from('不正な画像') });
  await expect(page.getByRole('alert')).toContainText('画像を読み込めません');
  await expect(page.getByRole('status').filter({ hasText: '選択範囲：2000 × 1000 px' })).toBeVisible();
  await analyzeSelectedImage(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('範囲指定中に別図面の読込を取り消しても、保持した範囲の解析を再開できる', async ({ page }) => {
  await page.goto('/planner'); await openImageImport(page);
  await page.getByRole('combobox', { name: '解析範囲',exact: true }).selectOption('area');
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: '元画像.png',mimeType: 'image/png',buffer: await syntheticCropImage(page) });
  await expect(page.getByRole('group', { name: '解析範囲の選択図',exact: true })).toBeVisible();
  await page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({ name: '別図面.json',mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 1,plan: editablePlan })) });
  await expect(page.locator('.change-confirmation')).toContainText('図面を置き換え');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: '解析範囲の選択図',exact: true })).toBeVisible();
  await analyzeSelectedImage(page);
});
