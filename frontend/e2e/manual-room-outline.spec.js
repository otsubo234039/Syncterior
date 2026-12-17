import { test, expect } from './fixtures/test.js';
import { editablePlan, editDrawing, pickEditPoint } from './fixtures/plan-edit.js';

const corners = [[1,1],[6,1],[6,5],[1,5]];
const plan = { ...editablePlan, walls: corners.map((start, i) => ({ id: `wall-${i}`, start, end: corners[(i + 1) % 4], openings: [] })) };
const undo = page => page.getByRole('region', { name: '図面の編集', exact: true }).getByRole('button', { name: '元に戻す', exact: true });
const redo = page => page.getByRole('region', { name: '図面の編集', exact: true }).getByRole('button', { name: 'やり直す', exact: true });
const vertex = page => page.getByRole('button', { name: '部屋指定点1', exact: true });

async function screenPoint(page, point) {
  return editDrawing(page).evaluate((svg, [x,y]) => {
    const p = new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }, point);
}

test('手動輪郭を壁端へ吸着して登録し解除・キー微調整・Undoと保存を保つ', async ({ page }, info) => {
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
  await page.goto('/planner');
  await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  await page.getByRole('button', { name: '輪郭を描き直す', exact: true }).click();
  await expect(page.getByLabel('輪郭の点を壁に合わせる', { exact: true })).toBeChecked();
  for (const [x,y] of corners) {
    const p = await screenPoint(page, [x + .04,y + .04]);
    if (info.project.name === 'mobile') await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
  }
  await expect(vertex(page)).toHaveAttribute('transform', 'translate(1 1)');
  await vertex(page).press('ArrowRight');
  await expect(vertex(page)).toHaveAttribute('transform', 'translate(1.01 1)');
  await undo(page).click(); await expect(vertex(page)).toHaveAttribute('transform', 'translate(1 1)');
  await redo(page).click(); await expect(vertex(page)).toHaveAttribute('transform', 'translate(1.01 1)');
  await undo(page).click();
  await page.getByLabel('輪郭の点を壁に合わせる', { exact: true }).uncheck();
  await page.getByRole('button', { name: '輪郭を描き直す', exact: true }).click();
  await pickEditPoint(page, [1.08,1.08]);
  await expect(vertex(page)).not.toHaveAttribute('transform', 'translate(1 1)');
  await page.getByLabel('輪郭の点を壁に合わせる', { exact: true }).check();
  await page.getByRole('button', { name: '輪郭を描き直す', exact: true }).click();
  for (const [x,y] of corners) await pickEditPoint(page, [x + .04,y + .04]);
  await page.getByLabel('部屋名', { exact: true }).fill('手動の部屋');
  await page.getByRole('button', { name: 'この部屋を登録', exact: true }).click();
  await expect(editDrawing(page).getByText('20.00 m²', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')).plan);
  expect(stored.walls).toEqual(plan.walls);
  expect(stored.annotations.rooms[0].points).toEqual(corners);
  expect(Object.keys(stored.annotations.rooms[0]).sort()).toEqual(['id','name','points']);
  await page.reload();
  await expect(editDrawing(page).getByText('手動の部屋', { exact: true })).toBeVisible();
});

test('拡大しても壁への吸着範囲は画面距離で決まりドラッグの取消と後始末を保つ', async ({ page }) => {
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
  await page.goto('/planner');
  await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  await page.getByRole('button', { name: '輪郭を描き直す', exact: true }).click();
  await page.getByRole('button', { name: '図面を拡大', exact: true }).click();
  const target = await screenPoint(page, [3,1]);
  await page.mouse.move(target.x, target.y + 6);
  await expect(page.getByLabel('壁への吸着位置', { exact: true })).toBeVisible();
  await page.mouse.click(target.x, target.y + 6);
  const initial = await vertex(page).getAttribute('transform');
  expect(Number(initial.split(' ')[1].replace(')', ''))).toBe(1);
  for (const cancel of ['Escape', 'pointercancel', 'blur']) {
    const box = await vertex(page).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(target.x + 25, target.y + 5);
    if (cancel === 'Escape') await page.keyboard.press('Escape');
    else if (cancel === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    else await vertex(page).dispatchEvent('pointercancel');
    await page.mouse.up();
    await expect(vertex(page)).toHaveAttribute('transform', initial);
    await expect(page.getByLabel('壁への吸着位置', { exact: true })).toHaveCount(0);
  }
  await page.mouse.move(target.x, target.y); await page.mouse.down();
  await page.mouse.move(target.x + 25, target.y + 5); await page.mouse.up();
  const moved = await vertex(page).getAttribute('transform');
  expect(moved).not.toBe(initial);
  expect(Number(moved.split(' ')[1].replace(')', ''))).toBe(1);
  await undo(page).click(); await expect(vertex(page)).toHaveAttribute('transform', initial);
  await redo(page).click(); await expect(vertex(page)).toHaveAttribute('transform', moved);
  await undo(page).click();
  await page.mouse.click(target.x, target.y + 18);
  const second = page.getByRole('button', { name: '部屋指定点2', exact: true });
  await expect(second).not.toHaveAttribute('transform', initial);
  const y = Number((await second.getAttribute('transform')).split(' ')[1].replace(')', ''));
  expect(y).toBeGreaterThan(1.1);
  await page.getByRole('button', { name: '距離を測る', exact: true }).click();
  await expect(page.getByLabel('壁への吸着位置', { exact: true })).toHaveCount(0);
});

test('凹形と狭い部屋のラベルを輪郭内へ配置し全文と面積は編集欄で確認できる', async ({ page }, info) => {
  const rooms = [
    { id: 'corridor', name: '廊下', points: [[.5,.5],[1.5,.5],[1.5,4],[5,4],[5,5],[.5,5]] },
    { id: 'narrow', name: 'ウォークイン収納部屋', points: [[6,.5],[6.2,.5],[6.2,5],[6,5]] },
  ];
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), { ...plan, annotations: { rooms, dimensions: [] } });
  await page.goto('/planner');
  const label = editDrawing(page).locator('.room-name-label').first();
  const position = await label.evaluate(node => [Number(node.getAttribute('x')), Number(node.getAttribute('y'))]);
  expect(position[0]).toBeGreaterThan(.5); expect(position[0]).toBeLessThan(1.5);
  expect(position[1]).toBeGreaterThan(4); expect(position[1]).toBeLessThan(5);
  const spans = label.locator('tspan');
  const box1 = await spans.nth(0).boundingBox(), box2 = await spans.nth(1).boundingBox();
  expect(box1.y + box1.height).toBeLessThanOrEqual(box2.y + 1);
  const center = await screenPoint(page, position);
  expect(Math.abs((box1.y + box2.y + box2.height) / 2 - center.y)).toBeLessThan(5);
  const select = page.getByLabel('登録した部屋', { exact: true });
  await select.selectOption('narrow');
  await expect(page.getByLabel('選択した部屋名', { exact: true })).toHaveValue('ウォークイン収納部屋');
  await expect(page.getByLabel('選択した部屋の面積', { exact: true })).toHaveText('0.90 m²');
  const narrow = editDrawing(page).locator('.room-name-label').nth(1);
  await expect(narrow.locator('tspan').first()).toHaveText(/…$/);
  await info.attach('凹形と狭い部屋の表示', { body: await page.screenshot({ path: info.outputPath('room-outline-labels.png') }), contentType: 'image/png' });
});
