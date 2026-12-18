import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { test, expect } from './fixtures/test.js';
import { seedEditablePlan, editablePlan, editDrawing, pickEditPoint } from './fixtures/plan-edit.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(plan => { if (!localStorage.getItem('syncterior.drawing')) localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })); }, newDrawing());
});

const button = (page, name) => page.getByRole('button', { name, exact: true });
const box = page => editDrawing(page).evaluate(svg => {
  const { x, y, width, height } = svg.viewBox.baseVal;
  return { x, y, width, height };
});
async function open(page) {
  await seedEditablePlan(page); await page.goto('/planner');
  await expect(editDrawing(page)).toBeVisible();
}

test('＋−ボタンとホイールで倍率を変え、表示位置を動かしても形状と保存を変更しない', async ({ page }) => {
  await open(page);
  const before = await box(page);
  await expect(button(page, '図面を縮小')).toBeDisabled();
  await button(page, '図面を拡大').click();
  await expect.poll(async () => (await box(page)).width).toBeCloseTo(before.width / 1.2, 5);
  await button(page, '図面を縮小').click();
  expect(await box(page)).toEqual(before);
  await editDrawing(page).scrollIntoViewIfNeeded();
  const rect = await editDrawing(page).boundingBox();
  const position = { x: Math.round(rect.x + rect.width * .55), y: Math.round(rect.y + rect.height * .4) };
  const anchor = () => editDrawing(page).evaluate((svg, p) => {
    const point = new DOMPoint(p.x, p.y).matrixTransform(svg.getScreenCTM().inverse());
    return [point.x, point.y];
  }, position);
  await page.mouse.move(position.x, position.y);
  const scrollY = await page.evaluate(() => window.scrollY);
  const point = await anchor();
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await box(page)).width).toBeLessThan(before.width);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  const after = await anchor();
  after.forEach((value, i) => expect(value).toBeCloseTo(point[i], 4));
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await box(page)).width).toBeCloseTo(before.width, 5);
  for (let i = 0; i < 10; i++) await button(page, '図面を拡大').evaluate(node => node.click());
  await expect(button(page, '図面を拡大')).toBeDisabled();
  await editDrawing(page).scrollIntoViewIfNeeded();
  const bounds = await editDrawing(page).boundingBox();
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
  const panBefore = await box(page);
  await page.mouse.move(x, y); await page.mouse.down({ button: 'middle' });
  await page.mouse.move(x - 30, y - 30, { steps: 4 }); await page.mouse.up({ button: 'middle' });
  await expect.poll(async () => (await box(page)).x).toBeGreaterThan(panBefore.x);
  await expect(button(page, '元に戻す')).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath('drawing-zoom.png'), fullPage: true });
  await button(page, '図面全体を表示').click();
  expect(await box(page)).toEqual(before);
  await button(page, '図面を保存').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')).plan)).toEqual(editablePlan);
  await page.reload(); expect(await box(page)).toEqual(before);
});

test('拡大後も指定した実寸位置に壁を追加し、元に戻せる', async ({ page }) => {
  await open(page);
  await button(page, '図面を拡大').click();
  await button(page, '図面を拡大').click();
  const pixelInMeters = await editDrawing(page).evaluate(svg => 1 / svg.getScreenCTM().a);
  await button(page, '壁を追加').click();
  await pickEditPoint(page, [3, 3]); await pickEditPoint(page, [5, 3]);
  await button(page, '元に戻す').click();
  await expect(button(page, '壁2を選択')).toHaveCount(0);
  await button(page, 'やり直す').click();
  await expect(button(page, '壁2を選択')).toBeVisible();
  await button(page, '図面を保存').click();
  const wall = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')).plan.walls[1]);
  wall.start.forEach((v, i) => expect(Math.abs(v - [3, 3][i])).toBeLessThan(pixelInMeters));
  wall.end.forEach((v, i) => expect(Math.abs(v - [5, 3][i])).toBeLessThan(pixelInMeters));
});

for (const reason of ['Esc', 'pointercancel', 'blur']) {
  test(`表示位置のドラッグを${reason}で終了すると、ポインターを動かしても追従せず再操作できる`, async ({ page }) => {
    await open(page);
    await button(page, '図面を拡大').click();
    await editDrawing(page).scrollIntoViewIfNeeded();
    const rect = await editDrawing(page).boundingBox();
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    await page.mouse.move(x, y); await page.mouse.down({ button: 'middle' });
    await page.mouse.move(x - 10, y - 10, { steps: 3 });
    if (reason === 'Esc') await page.keyboard.press('Escape');
    if (reason === 'pointercancel') await editDrawing(page).dispatchEvent('pointercancel');
    if (reason === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const stopped = await box(page);
    await page.mouse.move(x + 20, y + 20); await page.mouse.up({ button: 'middle' });
    expect(await box(page)).toEqual(stopped);
    await editDrawing(page).focus(); await page.keyboard.press('ArrowLeft');
    expect((await box(page)).x).toBeLessThan(stopped.x);
    await expect(button(page, '元に戻す')).toBeDisabled();
    await button(page, '図面を拡大').click();
    expect((await box(page)).width).toBeLessThan(stopped.width);
  });
}
