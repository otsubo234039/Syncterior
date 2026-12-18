import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures/test.js';
import { pickEditPoint, editDrawing, importDrawingImage } from './fixtures/plan-edit.js';
import { openDrawingTools, finishDrawingReplacement } from './fixtures/workspace.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(plan => { if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })); }, newDrawing());
});

const editor = page => page.getByRole('region', { name: '図面の編集', exact: true });
const saved = page => page.evaluate(() => ({ drawing: localStorage.getItem('syncterior.drawing'), room: localStorage.getItem('syncterior.personal-room') }));
async function room(page, name = 'リビング') {
  await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  await page.getByRole('button', { name: '輪郭を描き直す', exact: true }).click();
  for (const p of [[1,1],[5,1],[5,4],[1,4]]) await pickEditPoint(page, p);
  await page.getByLabel('部屋名', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'この部屋を登録', exact: true }).click();
  await page.getByRole('button',{name:'選択・線や頂点を動かす',exact:true}).click();
  await page.getByRole('button', { name: `部屋1：${name}を選択`, exact: true }).press('Enter');
}
async function dimension(page) {
  await page.getByRole('button', { name: '距離を測る', exact: true }).click();
  await pickEditPoint(page, [1,1]); await pickEditPoint(page, [4,5]);
  await expect(page.getByRole('status').filter({ hasText: '計測距離：5.00 m' })).toBeVisible();
  await page.getByRole('button', { name: '寸法線として記録', exact: true }).click();
}
async function dragHandle(page, label, delta, cancel) {
  const handle = page.getByRole('button', { name: label, exact: true });
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + delta[0], y + delta[1], { steps: 4 });
  if (cancel === 'Escape') await page.keyboard.press('Escape');
  if (cancel === 'pointercancel') await handle.dispatchEvent('pointercancel');
  await page.mouse.up();
}

test('距離を測って点を調整・取消しても図面保存と家具配置を変更しない', async ({ page }) => {
  await page.goto('/planner');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const before = await saved(page);
  await page.getByRole('button', { name: '距離を測る', exact: true }).click();
  await pickEditPoint(page, [1,1]); await pickEditPoint(page, [4,5]);
  await expect(page.getByRole('status').filter({ hasText: '計測距離：5.00 m' })).toBeVisible();
  await page.getByRole('button', { name: '計測点2', exact: true }).focus(); await page.keyboard.press('Shift+ArrowRight');
  await expect(page.getByRole('status').filter({ hasText: '計測距離：5.06 m' })).toBeVisible();
  await editor(page).getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '計測距離：5.00 m' })).toBeVisible();
  await editor(page).getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '計測距離：5.06 m' })).toBeVisible();
  const handle = page.getByRole('button', { name: '計測点2', exact: true });
  const position = await handle.getAttribute('transform');
  await dragHandle(page, '計測点2', [-25,-15], 'Escape');
  await expect(handle).toHaveAttribute('transform', position);
  await page.getByRole('button', { name: '計測を取り消す', exact: true }).click();
  await expect(handle).toHaveCount(0);
  expect(await saved(page)).toEqual(before);
  await pickEditPoint(page, [2,2]); await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '計測点1', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  expect(await saved(page)).toEqual(before);
});

test('部屋名・面積・斜めの寸法線を記録し表示切替・保存・JSON往復で復元できる', async ({ page }) => {
  await page.goto('/planner');
  await room(page); await dimension(page);
  await expect(editDrawing(page).getByText('リビング', { exact: true })).toBeVisible();
  await expect(editDrawing(page).getByText('12.00 m²', { exact: true })).toBeVisible();
  await expect(editDrawing(page).getByText('5.00 m', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const before = await saved(page), plan = JSON.parse(before.drawing).plan;
  for (const [index, expected] of [[1,1],[5,1],[5,4],[1,4]].entries()) {
    plan.annotations.rooms[0].points[index].forEach((n, axis) => expect(n).toBeCloseTo(expected[axis], 1));
  }
  for (const [side, expected] of [['start',[1,1]], ['end',[4,5]]]) {
    plan.annotations.dimensions[0][side].forEach((n, axis) => expect(n).toBeCloseTo(expected[axis], 1));
  }
  expect(plan.floors[0].points).toEqual([[0,0],[8,0],[8,6],[0,6]]);
  expect(plan.walls).toEqual([]); expect(JSON.parse(before.room).room.customPlan).toEqual(plan);
  for (const [label, text] of [['部屋名を表示','リビング'], ['部屋の面積を表示','12.00 m²'], ['寸法線を表示','5.00 m']]) {
    await page.getByLabel(label, { exact: true }).uncheck();
    await expect(editDrawing(page).getByText(text, { exact: true })).toHaveCount(0);
    await page.getByLabel(label, { exact: true }).check();
    await expect(editDrawing(page).getByText(text, { exact: true })).toBeVisible();
  }
  expect(await saved(page)).toEqual(before);
  await editDrawing(page).scrollIntoViewIfNeeded();
  const textSize = await editDrawing(page).getByText('リビング', { exact: true }).evaluate(node => {
    const parent = node.closest('text'); return Number(parent.getAttribute('font-size')) * parent.getScreenCTM().a;
  });
  expect(textSize).toBeCloseTo(12, 0);
  const strokeSize = await editDrawing(page).getByText('リビング', { exact: true }).evaluate(node => {
    const parent = node.closest('text'); return parseFloat(getComputedStyle(parent).strokeWidth) * parent.getScreenCTM().a;
  });
  expect(strokeSize).toBeLessThanOrEqual(3);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width === 390 ? 1440 : 390, height: viewport.height });
  await expect.poll(() => editDrawing(page).getByText('リビング', { exact: true }).evaluate(node => {
    const parent = node.closest('text'); return Number(parent.getAttribute('font-size')) * parent.getScreenCTM().a;
  })).toBeCloseTo(12, 0);
  expect(await saved(page)).toEqual(before);
  await page.setViewportSize(viewport);
  await page.screenshot({ path: test.info().outputPath('drawing-annotations.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await openDrawingTools(page); const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '図面を書き出す', exact: true }).click();
  const file = await download, data = await readFile(await file.path());
  expect(JSON.parse(data.toString())).toEqual(JSON.parse(before.drawing));
  await page.reload();
  await expect(editDrawing(page).getByText('リビング', { exact: true })).toBeVisible();
  await openDrawingTools(page);
  await page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({ name: 'annotations.json', mimeType: 'application/json', buffer: data });
  await finishDrawingReplacement(page);
  await expect(editDrawing(page).getByText('5.00 m', { exact: true })).toBeVisible();
  expect(await saved(page)).toEqual(before);
});

test('部屋名と輪郭・寸法の端点を編集し、ドラッグの取消・Undo・Redo・削除ができる', async ({ page }) => {
  await page.goto('/planner'); await room(page);
  await page.getByLabel('選択した部屋名', { exact: true }).fill('寝室');
  await page.getByRole('button', { name: '部屋名を更新', exact: true }).click();
  await expect(editDrawing(page).getByText('寝室', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '部屋の頂点1', exact: true }).focus(); await page.keyboard.press('Shift+ArrowLeft');
  await expect(editDrawing(page).getByText('12.15 m²', { exact: true })).toBeVisible();
  await dimension(page);
  const handle = page.getByRole('button', { name: '寸法線の終点', exact: true });
  const initial = await handle.getAttribute('transform');
  await dragHandle(page, '寸法線の終点', [20,-20], 'pointercancel');
  await expect(handle).toHaveAttribute('transform', initial);
  await dragHandle(page, '寸法線の終点', [20,-20]);
  await expect(handle).not.toHaveAttribute('transform', initial);
  await editor(page).getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect(editDrawing(page).getByText('5.00 m', { exact: true })).toBeVisible();
  await editor(page).getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect(editDrawing(page).getByText('5.00 m', { exact: true })).toHaveCount(0);
  await editDrawing(page).getByRole('button', { name: /^寸法線1：/ }).focus(); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '選択した寸法線を削除', exact: true }).click();
  await expect(editDrawing(page).getByRole('button', { name: /^寸法線1：/ })).toHaveCount(0);
  await editDrawing(page).getByRole('button', { name: '部屋1：寝室を選択', exact: true }).focus(); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '選択した部屋を削除', exact: true }).click();
  await expect(editDrawing(page).getByText('寝室', { exact: true })).toHaveCount(0);
});

test('部屋名の登録・変更は10文字までに制限される', async ({ page }) => {
  const name = '室'.repeat(10);
  await page.goto('/planner');
  await room(page, name);
  const renameInput = page.getByLabel('選択した部屋名', { exact: true });
  await expect(renameInput).toHaveAttribute('maxlength', '10');
  await renameInput.fill('室'.repeat(11));
  await expect(renameInput).toHaveValue(name);
  await page.getByRole('button', { name: '部屋名を更新', exact: true }).click();
  await expect(editDrawing(page).getByText(name, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  expect(JSON.parse((await saved(page)).drawing).plan.annotations.rooms[0].name).toBe(name);
  await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  const registrationInput = page.getByLabel('部屋名', { exact: true });
  await expect(registrationInput).toHaveAttribute('maxlength', '10');
  await registrationInput.fill('室'.repeat(11));
  await expect(registrationInput).toHaveValue(name);
});

test('自己交差した部屋や空白の部屋名を記録せず、画像から変換した図面にも注釈を付けられる', async ({ page }) => {
  await page.goto('/planner'); await importDrawingImage(page);
  await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  await page.getByRole('button', { name: '輪郭を描き直す', exact: true }).click();
  const save = page.getByRole('button', { name: 'この部屋を登録', exact: true });
  await expect(save).toBeDisabled();
  // 画像変換後も実寸8×6以内の点を使用する。
  for (const p of [[1,1],[3,3],[3,1],[1,3]]) await pickEditPoint(page, p);
  await page.getByLabel('部屋名', { exact: true }).fill('居間');
  await expect(save).toBeDisabled();
  await expect(page.getByRole('status').filter({ hasText: '辺の交差や点の間隔' })).toBeVisible();
  await page.getByRole('button', { name: '輪郭を描き直す', exact: true }).click();
  for (const p of [[1,1],[3,1],[3,3],[1,3]]) await pickEditPoint(page, p);
  await page.getByLabel('部屋名', { exact: true }).fill('  '); await expect(save).toBeDisabled();
  await page.getByLabel('部屋名', { exact: true }).fill('居間'); await save.click();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const before = await saved(page), data = JSON.parse(before.drawing);
  expect(data.plan.annotations.rooms[0].name).toBe('居間');
  expect(data.plan.walls.length).toBeGreaterThan(0);
  await page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({ name: 'broken.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...data, plan: { ...data.plan, annotations: { rooms: [], dimensions: [{ id: 'bad', start: [1,1], end: [1,1] }] } } })) });
  await expect(page.getByRole('alert')).toContainText('不正な図面');
  expect(await saved(page)).toEqual(before);
  await expect(editDrawing(page).getByText('居間', { exact: true })).toBeVisible();
});

test('拡大中も実寸距離を測って記録でき、倍率・表示位置の変更で注釈や保存を変更しない', async ({ page }) => {
  await page.goto('/planner'); await room(page);
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const before = await saved(page);
  await page.getByRole('button', { name: '図面を拡大', exact: true }).click();
  await page.getByRole('button', { name: '図面を拡大', exact: true }).click();
  await expect.poll(() => editDrawing(page).getByText('リビング', { exact: true }).evaluate(node => {
    const parent = node.closest('text'); return Number(parent.getAttribute('font-size')) * parent.getScreenCTM().a;
  })).toBeCloseTo(12, 0);
  await page.getByRole('button', { name: '距離を測る', exact: true }).click();
  await pickEditPoint(page, [2,2]); await pickEditPoint(page, [4,4]);
  await expect(page.getByRole('status').filter({ hasText: '計測距離：2.83 m' })).toBeVisible();
  expect(await saved(page)).toEqual(before);
  await page.getByRole('button', { name: '寸法線として記録', exact: true }).click();
  await page.getByRole('button', { name: '図面全体を表示', exact: true }).click();
  await expect(editDrawing(page).getByText('2.83 m', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const recorded = await saved(page), line = JSON.parse(recorded.drawing).plan.annotations.dimensions[0];
  for (const [key, point] of [['start',[2,2]], ['end',[4,4]]]) {
    line[key].forEach((n, axis) => expect(n).toBeCloseTo(point[axis], 1));
  }
  await page.getByRole('button', { name: '図面を拡大', exact: true }).click();
  await editDrawing(page).focus(); await page.keyboard.press('ArrowRight');
  expect(await saved(page)).toEqual(recorded);
});
