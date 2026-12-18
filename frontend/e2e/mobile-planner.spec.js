import { addCatalogItem, openLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';

// UA Client Hintsを提供するブラウザではUser-Agentよりmobileの値を優先する。
const desktopAgent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';
const iphoneAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const ipadAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15';

for (const device of [
  { name: 'Client HintsがPCを示す場合はiPhoneのUAでもPC版', mobile: false, userAgentData: { mobile: false }, userAgent: iphoneAgent },
  { name: 'Client Hintsがスマホを示す場合はPCのUAでもスマホ版', mobile: true, userAgentData: { mobile: true }, userAgent: desktopAgent },
  { name: 'Client HintsがないiPhoneではスマホ版', mobile: true, userAgent: iphoneAgent },
  { name: 'Client Hintsがないタッチ対応iPadではスマホ版', mobile: true, userAgent: ipadAgent, maxTouchPoints: 5 },
  { name: 'Client HintsがないPCではPC版', mobile: false, userAgent: desktopAgent },
]) {
  test(`端末判定：${device.name}を画面幅に関係なく表示する`, async ({ page }) => {
    await startWithEmptyRoom(page);
    await page.addInitScript(device => {
      for (const [key, value] of Object.entries({
        userAgentData: device.userAgentData, userAgent: device.userAgent,
        maxTouchPoints: device.maxTouchPoints ?? 0,
      })) Object.defineProperty(navigator, key, { configurable: true, value });
    }, device);
    for (const width of [1612, 721, 720, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/planner?layout=auto');
      await expect(page).toHaveTitle(device.mobile ? 'シンクテリア / スマホ版' : 'シンクテリア / 3Dレイアウト');
      await expect(page.locator(device.mobile ? '.mobile-room-planner' : '.room-planner.drawing-mode')).toBeVisible();
      await expect(page.locator(device.mobile ? '.room-planner' : '.mobile-room-planner')).toHaveCount(0);
    }
    // 明示指定は端末判定より優先し、どちらの版にも切り替えられる。
    for (const layout of ['desktop', 'mobile']) {
      await page.goto(`/planner?layout=${layout}`);
      await expect(page.locator(layout === 'mobile' ? '.mobile-room-planner' : '.room-planner')).toBeVisible();
      await expect(page.locator(layout === 'mobile' ? '.room-planner' : '.mobile-room-planner')).toHaveCount(0);
    }
  });
}

test('狭い画面でもスマホ版の主要UIとメニューが横にはみ出さない', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await page.setViewportSize({ width: 320, height: 780 });

  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(page.locator('.mobile-room-planner')).toBeVisible();
  await expect(page.locator('header .mobile-menu-toggle')).toBeVisible();
  await expect(page.locator('.mobile-room-planner .mobile-menu-toggle')).toHaveCount(0);

  const catalogTabs = page.locator('.mobile-room-planner .catalog-tabs');
  const tabSizes = await catalogTabs.evaluate(element => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(tabSizes.scrollWidth).toBeGreaterThan(tabSizes.clientWidth);
  await catalogTabs.scrollIntoViewIfNeeded();
  const tabsBounds = await catalogTabs.boundingBox();
  const dragStartX = tabsBounds.x + tabsBounds.width - 30;
  const dragY = tabsBounds.y + tabsBounds.height / 2;
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: dragStartX, y: dragY }],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: dragStartX - 220, y: dragY }],
    });
    await expect.poll(() => catalogTabs.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach();
  }
  await expect.poll(() => catalogTabs.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  const lastTabRight = await catalogTabs.locator('.catalog-tab').last().evaluate(element =>
    element.getBoundingClientRect().right);
  const tabsRight = await catalogTabs.evaluate(element => element.getBoundingClientRect().right);
  expect(lastTabRight).toBeLessThanOrEqual(tabsRight + 1);

  await page.getByRole('button', { name: 'メニューを開く' }).click();
  const menu = page.locator('.mobile-menu-panel');
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate(element =>
    element.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
});

test('スマホ版キャンバスの操作アイコンを縦に並べる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await page.setViewportSize({ width: 320, height: 780 });

  const tools = page.locator('.mobile-room-planner .canvas-tools .tool');
  await expect(tools).toHaveCount(8);
  const positions = await tools.evaluateAll(elements => elements.map(element => {
    const { x, y } = element.getBoundingClientRect();
    return { x, y };
  }));
  for (let index = 1; index < positions.length; index++) {
    expect(positions[index].y).toBeGreaterThan(positions[index - 1].y);
    expect(Math.abs(positions[index].x - positions[0].x)).toBeLessThan(1);
  }
});

test('タップした位置を中心に平面図を拡大・縮小できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');

  const plan = page.locator('.plan-view');
  const initialViewBox = (await plan.getAttribute('viewBox')).split(' ').map(Number);
  const bounds = await plan.boundingBox();
  const target = { x: bounds.x + bounds.width * 0.78, y: bounds.y + bounds.height * 0.24 };
  const anchor = await plan.evaluate((svg, point) => {
    const viewBox = svg.viewBox.baseVal;
    const localPoint = new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM().inverse());
    return [(localPoint.x - viewBox.x) / viewBox.width, (localPoint.y - viewBox.y) / viewBox.height];
  }, target);
  await page.mouse.click(target.x, target.y);
  await page.getByRole('button', { name: '平面図を拡大' }).click();
  const zoomedViewBox = (await plan.getAttribute('viewBox')).split(' ').map(Number);
  expect(zoomedViewBox[2]).toBeLessThan(initialViewBox[2]);
  expect(zoomedViewBox[0] + anchor[0] * zoomedViewBox[2]).toBeCloseTo(
    initialViewBox[0] + anchor[0] * initialViewBox[2]);
  expect(zoomedViewBox[1] + anchor[1] * zoomedViewBox[3]).toBeCloseTo(
    initialViewBox[1] + anchor[1] * initialViewBox[3]);
  await page.getByRole('button', { name: '平面図を縮小' }).click();
  const restoredViewBox = (await plan.getAttribute('viewBox')).split(' ').map(Number);
  expect(restoredViewBox[0]).toBeCloseTo(initialViewBox[0]);
  expect(restoredViewBox[1]).toBeCloseTo(initialViewBox[1]);
  expect(restoredViewBox[2]).toBeCloseTo(initialViewBox[2]);
  expect(restoredViewBox[3]).toBeCloseTo(initialViewBox[3]);

  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByRole('button', { name: '平面図を拡大' })).toHaveCount(0);
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await expect(page.getByRole('button', { name: '平面図を拡大' })).toBeVisible();
});

test('2本指のピンチで平面図を拡大し、1本指のドラッグで移動できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  const plan = page.locator('.plan-view');
  const bounds = await plan.boundingBox();
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const initialWidth = await plan.evaluate(svg => svg.viewBox.baseVal.width);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { id: 1, x: center.x - 30, y: center.y },
        { id: 2, x: center.x + 30, y: center.y },
      ],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { id: 1, x: center.x - 55, y: center.y },
        { id: 2, x: center.x + 55, y: center.y },
      ],
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => plan.evaluate(svg => svg.viewBox.baseVal.width)).toBeLessThan(initialWidth);

    const zoomedX = await plan.evaluate(svg => svg.viewBox.baseVal.x);
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ id: 3, x: center.x, y: center.y }],
    });
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ id: 3, x: center.x + 35, y: center.y + 15 }],
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => plan.evaluate(svg => svg.viewBox.baseVal.x)).toBeLessThan(zoomedX);
  } finally {
    await session.detach();
  }
});

test('選択中の家具パネルを家具カタログより上に表示する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await addCatalogItem(page, '2人掛けソファ');

  const properties = page.locator('.mobile-furniture-properties');
  const catalog = page.locator('.sidebar.catalog-only');
  await expect(properties).toBeVisible();
  const propertiesBounds = await properties.boundingBox();
  const catalogBounds = await catalog.boundingBox();
  expect(propertiesBounds.y + propertiesBounds.height).toBeLessThanOrEqual(catalogBounds.y);
});

test('床・壁のテクスチャ設定をシミュレーションと家具カタログの間に表示して変更できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');

  const scene = page.locator('.mobile-room-planner .canvas-wrap');
  const surfaces = page.getByRole('group', { name: '床・壁のテクスチャ' });
  const furnitureHeading = page.getByRole('heading', { name: '家具・家電を追加' });
  await expect(surfaces).toBeVisible();
  const sceneBounds = await scene.boundingBox();
  const surfacesBounds = await surfaces.boundingBox();
  const furnitureBounds = await furnitureHeading.boundingBox();
  expect(surfacesBounds.y).toBeGreaterThanOrEqual(sceneBounds.y + sceneBounds.height);
  expect(furnitureBounds.y).toBeGreaterThanOrEqual(surfacesBounds.y + surfacesBounds.height);

  const floor = surfaces.getByRole('combobox', { name: '床', exact: true });
  const wall = surfaces.getByRole('combobox', { name: '壁', exact: true });
  const wallMode = surfaces.getByRole('combobox', { name: '壁の表示', exact: true });
  await floor.selectOption('carpet');
  await wall.selectOption('gray');
  await wallMode.selectOption('solid');
  await expect(floor).toHaveValue('carpet');
  await expect(wall).toHaveValue('gray');
  await expect(wallMode).toHaveValue('solid');
});

test('スマホ版は3D閲覧専用で、メモを保存し、一人称の方向ボタンを表示する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await expect(page).toHaveTitle('シンクテリア / スマホ版');
  await expect(page.locator('.mobile-room-planner')).toBeVisible();
  await expect(page.getByText('家具数')).toHaveCount(0);
  await expect(page.getByText('面積')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '平面図', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.sidebar.catalog-only')).toBeVisible();
  await expect(page.locator('.sidebar:not(.catalog-only)')).toHaveCount(0);
  const menu = page.getByRole('button', { name: 'メニューを開く' });
  await menu.click();
  await expect(page.getByRole('button', { name: '図面モード', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: '共有' })).toBeVisible();
  await expect(page.getByRole('button', { name: '部屋を共有', exact: true })).toBeVisible();
  const openMemo = page.getByRole('button', { name: 'メモ', exact: true });
  await expect(openMemo).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'メニューを開く' })).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  await openMemo.click();
  const memoDialog = page.getByRole('dialog', { name: '部屋のメモ' });
  await expect(memoDialog).toBeVisible();
  await expect(page.getByRole('region', { name: '部屋の平面プレビュー' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(memoDialog).toHaveCount(0);
  await expect(menu).toBeFocused();

  await menu.click();
  await openMemo.click();
  const memo = page.getByRole('textbox', { name: '部屋のメモ' });
  const memoStatus = page.getByRole('status').filter({ hasText: 'このブラウザに保存されます。' });
  await expect(memoStatus).toBeVisible();
  const headingBounds = await page.locator('.mobile-room-memo-header').boundingBox();
  const statusBounds = await memoStatus.boundingBox();
  const memoBounds = await memo.boundingBox();
  expect(statusBounds.y).toBeGreaterThanOrEqual(headingBounds.y + headingBounds.height);
  expect(statusBounds.y + statusBounds.height).toBeLessThanOrEqual(memoBounds.y);
  await memo.fill('採寸してから家具を選ぶ');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.memo))
    .toBe('採寸してから家具を選ぶ');
  await page.getByRole('button', { name: '部屋のメモを閉じる' }).click();
  await page.reload();
  await menu.click();
  await page.getByRole('button', { name: 'メモ', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '部屋のメモ' })).toHaveValue('採寸してから家具を選ぶ');
  await page.getByRole('button', { name: '部屋のメモを閉じる' }).click();
  await addCatalogItem(page, '2人掛けソファ');
  const furniture = page.getByRole('button', { name: '2人掛けソファを選択' });
  await expect(furniture).toBeVisible();
  const x = page.getByLabel('左右位置 (X)');
  const beforeX = await x.inputValue();
  await furniture.scrollIntoViewIfNeeded();
  const bounds = await furniture.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 28, bounds.y + bounds.height / 2 + 18, { steps: 4 });
  await page.mouse.up();
  await expect(x).not.toHaveValue(beforeX);
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByRole('region', { name: '部屋の3Dプレビュー' })).toBeVisible();
  await expect(page.locator('.sidebar.catalog-only, .mobile-furniture-properties')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '選択を削除' })).toHaveCount(0);
  await page.getByRole('button', { name: '一人称', exact: true }).click();
  const movement = page.getByRole('group', { name: '一人称の移動' });
  await expect(movement.getByRole('button', { name: '前へ移動' })).toBeVisible();
  await expect(movement.getByRole('button', { name: '左へ移動' })).toBeVisible();
  await expect(movement.getByRole('button', { name: '後ろへ移動' })).toBeVisible();
  await expect(movement.getByRole('button', { name: '右へ移動' })).toBeVisible();
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.getByRole('region', { name: '図面モード' })).toBeVisible();
  await expect(page.getByRole('button', { name: '壁を追加', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '図面から3Dを表示', exact: true })).toBeVisible();
});

test('図面モードの編集操作と保存ボタンをスマホ幅で押しやすく配置する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await page.setViewportSize({ width: 320, height: 780 });
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();

  await expect(page.getByRole('region', { name: '図面の編集' })).toBeVisible();
  const methods = page.locator('.floor-edit-toolbar[aria-label="図面の編集方法"] button');
  await expect(methods).toHaveCount(11);
  await expect(methods.filter({ hasText: '距離を測る' })).toBeVisible();
  await expect(methods.filter({ hasText: '部屋を登録' })).toBeVisible();
  const methodHeights = await methods.evaluateAll(buttons =>
    buttons.map(button => button.getBoundingClientRect().height));
  expect(Math.min(...methodHeights)).toBeGreaterThanOrEqual(44);

  const actions = page.locator('.drawing-editor .floor-edit-actions button');
  await expect(actions).toHaveCount(2);
  const actionHeights = await actions.evaluateAll(buttons =>
    buttons.map(button => button.getBoundingClientRect().height));
  expect(Math.min(...actionHeights)).toBeGreaterThanOrEqual(44);
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('スマホ版図面モードで最新の表示移動・ズーム・保存操作を画面内に収める', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();

  for (const viewport of [{ width: 320, height: 780 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => ({
      horizontal: document.documentElement.scrollWidth <= innerWidth,
      vertical: document.documentElement.scrollHeight <= innerHeight,
      scrollY: window.scrollY,
    }))).toEqual({ horizontal: true, vertical: true, scrollY: 0 });

    const drawing = page.locator('.floor-edit-drawing');
    const drawingBounds = await drawing.boundingBox();
    expect(drawingBounds.height).toBeGreaterThan(120);
    await expect(page.locator('.drawing-stage .camera-pan-buttons')).toBeHidden();
    await expect(page.getByRole('button', { name: '図面を拡大' })).toBeVisible();
    await expect(page.getByRole('button', { name: '図面全体を表示' })).toBeVisible();

    for (const name of ['図面を保存', '図面から3Dを表示']) {
      const bounds = await page.getByRole('button', { name, exact: true }).boundingBox();
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    }

    await page.getByRole('button', { name: '図面を拡大' }).click();
    await expect(page.getByRole('status', { name: '図面の表示倍率' })).toHaveText('120%');
    await page.getByRole('button', { name: '図面全体を表示' }).click();
  }
});

test('スマホ版の図面保存警告を編集図の近くに表示する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    window.__denyDrawingSave = true;
    Storage.prototype.setItem = function (key, value) {
      if (window.__denyDrawingSave && key === 'syncterior.drawing') throw new DOMException('Quota', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await openLayout(page, '/mobile?layout=mobile');
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();

  const warning = page.getByRole('alert').filter({ hasText: '図面を保存できません' });
  await expect(warning).toBeVisible();
  await expect(page.locator('.drawing-notice')).toHaveCount(0);
  const warningBounds = await warning.boundingBox();
  const drawingBounds = await page.locator('.floor-edit-drawing').boundingBox();
  expect(warningBounds).not.toBeNull();
  expect(drawingBounds).not.toBeNull();
  expect(warningBounds.y + warningBounds.height).toBeLessThanOrEqual(drawingBounds.y);
  expect(drawingBounds.y - warningBounds.y - warningBounds.height).toBeLessThan(20);
});
