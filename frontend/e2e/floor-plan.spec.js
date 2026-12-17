import { generateDrawing, reloadLayout, openImageImport, convertAndPreview, finishDrawingReplacement, acceptChange } from './fixtures/workspace.js';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { isFloorPlan, wallLength } from '../src/features/room-planner/utils/floor-plan.js';
import { evaluateLayoutReferences, evaluateWallReferences } from '../src/features/room-planner/utils/floor-plan-evaluation.js';
import { test, expect } from './fixtures/test.js';
import { measurementDrawing, pickMeasurementPoint, calibrateDrawing, calibrateDrawingByTatami } from './fixtures/floor-plan.js';

const references = JSON.parse(readFileSync(new URL('./fixtures/floor-plans/references.json', import.meta.url), 'utf8'));
const storage = page => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')));

test('部屋の帖数で縦横比を保って概算補正し、再適用・換算値変更・取消を経て図面と3Dを別に保存できる', async ({ page }, testInfo) => {
  await page.goto('/planner');
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/colored.jpg', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  const dimensions = () => measurementDrawing(page).evaluate(svg => {
    const [, , w, d] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    const rect = svg.querySelector('.floor-measure-area');
    return { w, d, area: Number(rect.getAttribute('width')) * Number(rect.getAttribute('height')) };
  });
  const before = await calibrateDrawingByTatami(page);
  const first = await dimensions();
  expect(first.w).toBeCloseTo(before.w * before.factor, 6);
  expect(first.w / first.d).toBeCloseTo(before.w / before.d, 10);
  expect(first.area).toBeCloseTo(6.5 * 1.62, 8);
  await expect(page.getByRole('status').filter({ hasText: '全体のサイズを補正しました（概算）。' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await testInfo.attach('帖数によるサイズ補正', { body: await page.locator('.floor-import').screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: 'サイズを合わせる', exact: true }).click();
  expect(await dimensions()).toEqual(first);
  await page.getByLabel('1帖の面積 (m²)', { exact: true }).fill('1.824');
  await page.getByRole('button', { name: 'サイズを合わせる', exact: true }).click();
  expect((await dimensions()).area).toBeCloseTo(6.5 * 1.824, 8);
  await page.getByRole('button', { name: 'サイズ補正を取り消す', exact: true }).click();
  expect(await dimensions()).toEqual(first);
  await page.getByLabel('選択した部屋の帖数', { exact: true }).fill('999999');
  await page.getByRole('button', { name: 'サイズを合わせる', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('補正後の寸法が対応範囲外です。');
  expect(await dimensions()).toEqual(first);
  await page.getByLabel('選択した部屋の帖数', { exact: true }).fill('0');
  await page.getByRole('button', { name: 'サイズを合わせる', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('輪郭・帖数・換算値を確認してください。');
  expect(await dimensions()).toEqual(first);
  // 補正だけでは図面・家具のどちらも保存しない。
  expect(await storage(page)).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('syncterior.drawing'))).toBeNull();
  await page.getByRole('button', { name: '図面へ変換', exact: true }).click();
  await finishDrawingReplacement(page);
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')));
  expect(saved.plan.w).toBeCloseTo(first.w, 8);
  expect(saved.plan.d).toBeCloseTo(first.d, 8);
  expect((await storage(page)).room.customPlan).toEqual(saved.plan);
  await generateDrawing(page);
  expect((await storage(page)).room.customPlan).toEqual(saved.plan);
  await reloadLayout(page);
  expect((await storage(page)).room.customPlan).toEqual(saved.plan);
});

test('帖数の対象をキーボードで調整し、方式切替で選択を消し、画像再解析で古い補正を残さない', async ({ page }) => {
  await page.goto('/planner');
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/colored.jpg', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  await calibrateDrawingByTatami(page);
  const endpoint = page.getByRole('button', { name: '計測の終点', exact: true });
  const before = await endpoint.getAttribute('transform');
  await endpoint.focus(); await page.keyboard.press('ArrowRight');
  await expect(endpoint).not.toHaveAttribute('transform', before);
  await page.getByRole('button', { name: '2点を選び直す', exact: true }).click();
  await pickMeasurementPoint(page, [.2, .3]); await pickMeasurementPoint(page, [.2, .7]);
  await expect(page.getByRole('button', { name: 'サイズを合わせる', exact: true })).toBeDisabled();
  await page.getByRole('combobox', { name: 'サイズ合わせの方法', exact: true }).selectOption('length');
  await expect(endpoint).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'サイズを合わせる', exact: true })).toBeDisabled();
  await calibrateDrawing(page);
  await page.getByRole('combobox', { name: 'サイズ合わせの方法', exact: true }).selectOption('tatami');
  await page.getByRole('button', { name: '画像を再解析', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  await expect(page.getByLabel('選択した部屋の帖数', { exact: true })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'サイズ補正を取り消す', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'サイズを合わせる', exact: true })).toBeDisabled();
  expect(await storage(page)).toBeNull();
});

for (const [name, file] of [['白黒図面', 'monochrome'], ['着色図面', 'colored'], ['黒背景の図面', 'dark-background'], ['木目のある図面', 'textured']]) {
  test(`${name}を実際のOpenCVで解析し、一辺でサイズを合わせた枠を保存・復元できる`, async ({ page }, testInfo) => {
    await page.goto('/planner');
    await openImageImport(page);
    await expect(page.getByRole('combobox', { name: '検出感度' })).toHaveCount(0);
    await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL(`./fixtures/floor-plans/${file}.jpg`, import.meta.url)));
    await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
    await expect(measurementDrawing(page)).toBeVisible();
    const walls = await page.locator('.floor-drawing .floor-wall').count();
    expect(walls).toBeGreaterThan(2);
    for (const name of ['空の枠から編集', '壁を数値で追加', '全体寸法を更新']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await expect(page.getByLabel('模型の表示倍率')).toHaveCount(0);
    const before = await calibrateDrawing(page);
    await testInfo.attach(`${file}-calibration`, { body: await page.locator('.floor-import').screenshot(), contentType: 'image/png' });
    expect(await storage(page)).toBeNull();
    await convertAndPreview(page);
    await expect(page.getByRole('heading', { name: '取込間取り' })).toBeVisible();
    const value = await storage(page);
    expect(value.version).toBe(2); expect(value.room.items).toHaveLength(0);
    expect(value.room.customPlan.h).toBe(2.4);
    expect(value.room.customPlan.w).toBeCloseTo(before.w * 1.2, 6);
    expect(value.room.customPlan.d).toBeCloseTo(before.d * 1.2, 6);
    expect(value.room.customPlan.walls).toHaveLength(walls);
    const reference = references.images[file], model = value.room.customPlan;
    const lines = model.walls.map(w => [w.start[0] / model.w * reference.width, w.start[1] / model.d * reference.height,
      w.end[0] / model.w * reference.width, w.end[1] / model.d * reference.height]);
    const metrics = evaluateWallReferences(lines, reference, references.tolerance);
    expect(evaluateLayoutReferences(model, reference), '開口と出っ張りの立体形状を保持する').toEqual({ blockedOpenings: 0, missingWallPoints: 0, unexpectedSolidPoints: 0 });
    expect(metrics.coverage, '目視で注釈した一部の壁を十分に拾う').toBeGreaterThanOrEqual(file === 'dark-background' ? .85 : reference.minCoverage);
    expect(metrics.nonWallLength, '指定した文字・家具・タイル領域の誤検出を抑える').toBeLessThanOrEqual(reference.maxNonWallLength);
    await testInfo.attach(`${file}-partial-evaluation`, { body: JSON.stringify(metrics), contentType: 'application/json' });
    await testInfo.attach(`${file}-model`, { body: JSON.stringify(value, null, 2), contentType: 'application/json' });
    await reloadLayout(page);
    await expect(page.getByRole('heading', { name: '取込間取り' })).toBeVisible();
    await openImageImport(page);
    await expect(measurementDrawing(page)).toBeVisible();
    await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
    const createButton = page.getByRole('button', { name: '共有リンクを作成', exact: true });
    await expect(createButton).toBeEnabled();
    await createButton.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('取り込んだ間取りの共有はまだ利用できません');
    await page.keyboard.press('Escape');
  });
}

test('不正な画像と中止後の再解析を処理し、既存の配置を保持する', async ({ page }) => {
  await page.goto('/planner');
  await openImageImport(page);
  const input = page.getByLabel('間取り画像', { exact: true });
  await input.setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('invalid') });
  await expect(page.getByRole('alert')).toContainText('JPEG・PNG・WebP');
  await expect(page.getByRole('heading', { name: '図面モード', exact: true })).toBeVisible();
  await input.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
  await expect(page.getByRole('alert')).toBeVisible();
  // OpenCV配布の読み込み中に中止し、古い解析結果が後から適用されないことを確認する。
  let blocked;
  await page.route(/opencv[^/]*\.js/, route => { blocked = route; });
  await input.setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/monochrome.jpg', import.meta.url)));
  await page.getByRole('button', { name: '解析を中止', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '解析を中止しました。' })).toBeVisible();
  await page.unroute(/opencv[^/]*\.js/);
  await blocked?.abort().catch(() => {});
  await input.setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/colored.jpg', import.meta.url)));
  await acceptChange(page, '画像を切り替える');
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
});

test('認識された長い壁の途中でも任意の2点を基準にでき、補正の取消と再適用で保存前の配置を保つ', async ({ page }) => {
  await page.goto('/planner');
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/colored.jpg', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  const before = await calibrateDrawing(page);
  const dimensions = () => measurementDrawing(page).evaluate(svg => { const [, , w, d] = svg.getAttribute('viewBox').split(/\s+/).map(Number); return { w, d }; });
  expect((await dimensions()).w).toBeCloseTo(before.w * 1.2, 6);
  await page.getByRole('button', { name: 'サイズを合わせる', exact: true }).click();
  expect((await dimensions()).w).toBeCloseTo(before.w * 1.2, 6);
  await page.getByRole('button', { name: 'サイズ補正を取り消す', exact: true }).click();
  expect((await dimensions()).w).toBeCloseTo(before.w, 6);
  expect(await storage(page)).toBeNull();
  await page.getByLabel('測った一辺の長さ (m)', { exact: true }).fill('9999');
  await page.getByRole('button', { name: 'サイズを合わせる', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('補正後の寸法が対応範囲外です。');
  expect((await dimensions()).w).toBeCloseTo(before.w, 6);
  await page.getByRole('button', { name: '2点を選び直す', exact: true }).click();
  await expect(page.getByRole('button', { name: 'サイズを合わせる', exact: true })).toBeDisabled();
  await pickMeasurementPoint(page, [.5, .4]);
  await page.getByRole('button', { name: '終点を指定', exact: true }).click();
  // キーボードで同じ点まで戻してゼロ距離を作る。
  await pickMeasurementPoint(page, [.6, .4]);
  for (const name of ['計測の始点', '計測の終点']) {
    await page.getByRole('button', { name, exact: true }).focus();
    for (let i = 0; i < 50; i++) {
      await page.keyboard.press('Shift+ArrowLeft'); await page.keyboard.press('Shift+ArrowUp');
    }
  }
  await expect(page.getByRole('button', { name: 'サイズを合わせる', exact: true })).toBeDisabled();
  const endpoint = page.getByRole('button', { name: '計測の終点', exact: true });
  await endpoint.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'サイズを合わせる', exact: true })).toBeEnabled();
});

test('長辺1024pxへ縮小する追加図面を解析し、短い断片があっても保存・復元できる', async ({ page }) => {
  await page.goto('/planner');
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/holdout/riverside.png', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  await calibrateDrawing(page);
  await convertAndPreview(page);
  await expect(page.getByRole('heading', { name: '取込間取り' })).toBeVisible();
  const saved = await storage(page);
  expect(isFloorPlan(saved.room.customPlan)).toBe(true);
  expect(saved.room.customPlan.walls.length).toBeGreaterThan(50);
  expect(saved.room.customPlan.walls.every(wall => wallLength(wall) >= .02)).toBe(true);
  await reloadLayout(page);
  await expect(page.getByRole('heading', { name: '取込間取り' })).toBeVisible();
  expect(await storage(page)).toEqual(saved);
});

test('通常解析が空になる色付き壁の追加図面を自動再解析し、保存して編集を続けられる', async ({ page }) => {
  await page.goto('/planner');
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/holdout/cottage.png', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();

  await calibrateDrawing(page);
  await convertAndPreview(page);
  await expect(page.getByRole('heading', { name: '取込間取り' })).toBeVisible();
  expect((await storage(page)).room.customPlan.walls.length).toBeGreaterThan(10);
});

test('透明PNGの黒い枠を白背景と同じ形状で取り込み保存できる', async ({ page }) => {
  await page.goto('/planner');
  const plans = [];
  for (const transparent of [false, true]) {
    // 復元した配置から図面モードの変換パネルを開き直す。
    if (transparent) await reloadLayout(page);
    const bytes = await page.evaluate(transparent => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 200;
      const ctx = canvas.getContext('2d');
      if (!transparent) { ctx.fillStyle = '#fff'; ctx.fillRect(0,0,200,200); }
      ctx.fillStyle = '#1e1e1e';
      ctx.fillRect(20,20,165,5); ctx.fillRect(20,20,5,165);
      ctx.fillRect(180,20,5,165); ctx.fillRect(20,180,165,5);
      return Array.from(Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), char => char.charCodeAt(0)));
    }, transparent);
    await openImageImport(page);
    await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: 'frame.png', mimeType: 'image/png', buffer: Buffer.from(bytes) });
    await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
    await expect(page.locator('.floor-drawing line')).toHaveCount(4);
    await convertAndPreview(page);
    await expect(page.getByRole('heading', { name: '取込間取り' })).toBeVisible();
    plans.push((await storage(page)).room.customPlan);
  }
  expect(plans[1]).toEqual(plans[0]);
  await reloadLayout(page);
  await expect(page.getByRole('heading', { name: '取込間取り' })).toBeVisible();
  expect((await storage(page)).room.customPlan).toEqual(plans[1]);
});

test('計測点をドラッグしても保存せず、ポインターのキャンセル後も選び直せる', async ({ page }) => {
  await page.goto('/planner');
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/monochrome.jpg', import.meta.url)));
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  await pickMeasurementPoint(page, [.22, .42]); await pickMeasurementPoint(page, [.47, .42]);
  const start = page.getByRole('button', { name: '計測の始点', exact: true });
  await start.scrollIntoViewIfNeeded();
  const endBefore = await page.getByRole('button', { name: '計測の終点', exact: true }).getAttribute('transform');
  const before = await start.getAttribute('transform'), box = await start.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await expect.poll(() => start.evaluate(el => el.hasPointerCapture(1))).toBe(true);
  await page.mouse.move(box.x + box.width / 2 + 35, box.y + box.height / 2 + 10, { steps: 4 });
  await expect(start).not.toHaveAttribute('transform', before);
  await start.dispatchEvent('pointercancel', { pointerId: 1 });
  await expect.poll(() => start.evaluate(el => el.hasPointerCapture(1))).toBe(false);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: '計測の終点', exact: true })).toHaveAttribute('transform', endBefore);
  expect(await storage(page)).toBeNull();
  await page.getByRole('button', { name: '2点を選び直す', exact: true }).click();
  await expect(start).toHaveCount(0);
  await pickMeasurementPoint(page, [.2, .3]); await pickMeasurementPoint(page, [.6, .3]);
  await expect(page.getByRole('button', { name: 'サイズを合わせる', exact: true })).toBeEnabled();
});
