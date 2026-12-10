import { addCatalogItem, openLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';

test('PC版の平面図をホイール・ボタン・中ボタンドラッグで拡大・移動できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/planner');
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const plan = page.getByLabel('部屋の平面図');
  const initial = await plan.evaluate(svg => {
    const box = svg.viewBox.baseVal;
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  });
  await page.getByRole('button', { name: '平面図を拡大', exact: true }).click();
  await expect.poll(async () => plan.evaluate(svg => svg.viewBox.baseVal.width)).toBeLessThan(initial.width);

  const bounds = await plan.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => plan.evaluate(svg => svg.viewBox.baseVal.width)).toBeLessThan(initial.width / 1.24);

  const beforePan = await plan.evaluate(svg => {
    const box = svg.viewBox.baseVal;
    return { x: box.x, y: box.y };
  });
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(bounds.x + bounds.width / 2 - 30, bounds.y + bounds.height / 2 - 20, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
  await expect.poll(async () => plan.evaluate(svg => svg.viewBox.baseVal.x)).not.toBe(beforePan.x);

  expect(await page.evaluate(() => localStorage.getItem('syncterior.personal-room'))).not.toBeNull();
});

test('平面図の拡大と表示移動は保存を変えず、ホイールの既定動作を抑止し中断後は移動しない', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page);
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const plan = page.getByLabel('部屋の平面図', { exact: true });
  const saved = await page.evaluate(() => localStorage.getItem('syncterior.personal-room'));
  const initial = await plan.getAttribute('viewBox');
  const wheel = delta => plan.evaluate((svg, delta) => {
    const bounds = svg.getBoundingClientRect();
    const event = new WheelEvent('wheel', {
      bubbles: true, cancelable: true, clientX: bounds.x + bounds.width / 2,
      clientY: bounds.y + bounds.height / 2, ...delta,
    });
    svg.dispatchEvent(event);
    return event.defaultPrevented;
  }, delta);
  expect(await wheel({ deltaY: -100 })).toBe(true);
  await expect(plan).not.toHaveAttribute('viewBox', initial);
  const zoomed = await plan.getAttribute('viewBox');
  expect(await wheel({ deltaX: 100, deltaY: 0 })).toBe(false);
  await expect(plan).toHaveAttribute('viewBox', zoomed);
  await plan.focus();
  await page.keyboard.press('ArrowRight');
  await expect(plan).not.toHaveAttribute('viewBox', zoomed);

  for (const type of ['pointercancel', 'lostpointercapture', 'blur', 'visibilitychange']) {
    const bounds = await plan.boundingBox();
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    const before = await plan.getAttribute('viewBox');
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'middle' });
    try {
      await page.mouse.move(x + 15, y + 10);
      await expect(plan).not.toHaveAttribute('viewBox', before);
      if (type === 'pointercancel' || type === 'lostpointercapture') {
        await plan.dispatchEvent(type, { pointerId: 1 });
      } else {
        await page.evaluate(type => (type === 'blur' ? window : document).dispatchEvent(new Event(type)), type);
      }
      const stopped = await plan.getAttribute('viewBox');
      await page.mouse.move(x + 30, y + 20);
      await expect(plan).toHaveAttribute('viewBox', stopped);
      await expect.poll(() => plan.evaluate(svg => svg.hasPointerCapture(1))).toBe(false);
    } finally {
      await page.mouse.up({ button: 'middle' });
    }
  }
  expect(await page.evaluate(() => localStorage.getItem('syncterior.personal-room'))).toBe(saved);
});

test('平面図・3D・一人称だけを表示し切り替えても家具の配置・選択・個人保存を変更しない', async ({ page }) => {
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await page.getByLabel('前後位置 (Z)').fill('1.5');
  await page.getByLabel('左右位置 (X)').fill('0.5');
  const saved = await page.evaluate(() => localStorage.getItem('syncterior.personal-room'));
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await expect(page.getByLabel('部屋の平面図')).toBeVisible();
  await expect(page.getByRole('button', { name: 'デスクを選択', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('左右位置 (X)')).toHaveValue('0.5');
  await page.getByRole('button', { name: 'ダブルベッドを選択', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'ダブルベッド', exact: true })).toBeVisible();
  for (const name of ['3D', '一人称', '平面図', '3D']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name: 'ダブルベッド', exact: true })).toBeVisible();
    const controls = page.getByRole('group', { name: '表示と視点' });
    await expect(controls.getByRole('button')).toHaveText(['平面図', '3D', '一人称']);
    await expect(page.getByRole('button', { name: /^(初期視点|正面)$/ })).toHaveCount(0);
  }
  expect(await page.evaluate(() => localStorage.getItem('syncterior.personal-room'))).toBe(saved);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('平面図で選択した家具を数値編集・回転・削除できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'ダブルベッド');
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await page.getByRole('button', { name: 'ダブルベッドを選択', exact: true }).click();
  await page.getByLabel('左右位置 (X)').fill('0.4');
  await page.getByRole('button', { name: '90° 回転' }).click();
  await expect(page.getByRole('button', { name: 'ダブルベッドを選択', exact: true })).toHaveAttribute('transform', /translate\(0.4 /);
  await page.getByRole('button', { name: '選択を削除', exact: true }).click();
  await expect(page.getByRole('button', { name: 'ダブルベッドを選択', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '3D', exact: true }).click();
});

test('取込間取りの床・厚い壁・扉と窓を平面図に表示し配置を維持する', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('syncterior.personal-room', JSON.stringify({
    version: 2, room: { planKey: 'custom', items: [], customPlan: {
      version: 1, name: '取込図面', w: 5, d: 4, h: 2.5, wallThickness: .12,
      floors: [{ id: 'floor', kind: 'room', points: [[0,0],[5,0],[5,2],[3,2],[3,4],[0,4]] }],
      walls: [{ id: 'wall', start: [0,0], end: [5,0], thicknessRatio: 2, openings: [
        { id: 'door', kind: 'door', offset: 1, width: .9, bottom: 0, height: 2 },
        { id: 'window', kind: 'window', offset: 3, width: 1, bottom: 1, height: 1 },
      ] }],
    } },
  })));
  await openLayout(page, '/planner');
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  const drawing = page.getByLabel('部屋の平面図');
  await expect(drawing.locator('polygon')).toHaveAttribute('points', '-2.5,-2 2.5,-2 2.5,0 0.5,0 0.5,2 -2.5,2');
  await expect(drawing.locator('path[stroke="#46554c"]').first()).toHaveAttribute('stroke-width', '0.24');
  await expect(drawing.locator('path[stroke="#fff"]')).toHaveCount(1);
  await expect(drawing.locator('path[stroke="#83aebe"]')).toHaveCount(1);
  await addCatalogItem(page, 'デスク');
  await expect(drawing.getByRole('button', { name: 'デスクを選択' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '3D', exact: true }).click();
});
