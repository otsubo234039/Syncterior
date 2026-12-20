import { addCatalogItem, enterLayout, openLayout, startWithEmptyRoom } from './fixtures/workspace.js';
import { editablePlan } from './fixtures/plan-edit.js';
import { test, expect } from './fixtures/test.js';

// PCランナーでもスマホ画面のタップ操作を実ブラウザで確認する。
test.use({ hasTouch: true });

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
  await expect(tools).toHaveCount(6);
  const positions = await tools.evaluateAll(elements => elements.map(element => {
    const { x, y } = element.getBoundingClientRect();
    return { x, y };
  }));
  for (let index = 1; index < positions.length; index++) {
    expect(positions[index].y).toBeGreaterThan(positions[index - 1].y);
    expect(Math.abs(positions[index].x - positions[0].x)).toBeLessThan(1);
  }
});

test('図面モードはサイドバーをなくして編集アイコンを図面上に表示する', async ({ page }) => {
  const planWithRoomAnnotation = {
    ...editablePlan,
    annotations: {
      rooms: [{ id: 'room-label', name: '居間', points: [[1,1],[5,1],[5,4],[1,4]] }],
      dimensions: [],
    },
  };
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), planWithRoomAnnotation);
  await openLayout(page, '/mobile?layout=mobile');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('header .mobile-menu-toggle').click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();

  const editor = page.locator('.mobile-room-planner.is-drawing-mode .drawing-editor');
  const tools = editor.locator('.drawing-tools');
  const stage = editor.locator('.drawing-stage');
  const description = tools.locator(':scope > p[role="status"]');
  const notice = tools.locator('.drawing-tools-header > .floor-edit-notice');
  await expect(notice).toHaveText('保存した図面を開きました。');
  await expect(tools).toBeVisible();
  await expect(tools.getByRole('button', { name: '選択・線や頂点を動かす', exact: true })).toBeVisible();
  await expect(description).toBeVisible();
  const layout = await editor.evaluate(element => {
    const toolsElement = element.querySelector('.drawing-tools');
    const stageElement = element.querySelector('.drawing-stage');
    const button = toolsElement.querySelector('[aria-label="図面の編集方法"] button');
    const summary = toolsElement.querySelector('.drawing-metadata-panel > summary');
    const descriptionElement = toolsElement.querySelector(':scope > p[role="status"]');
    const toolbarElement = toolsElement.querySelector('.drawing-tool-controls');
    const editToolbarElement = toolsElement.querySelector('.floor-edit-toolbar[aria-label="図面の編集方法"]');
    const noticeElement = toolsElement.querySelector('.drawing-tools-header > .floor-edit-notice');
    const toolsRect = toolsElement.getBoundingClientRect();
    const stageRect = stageElement.getBoundingClientRect();
    const editorRect = element.getBoundingClientRect();
    const toolbarRect = toolbarElement.getBoundingClientRect();
    const editToolbarRect = editToolbarElement.getBoundingClientRect();
    const summaryRect = summary.getBoundingClientRect();
    const noticeRect = noticeElement.getBoundingClientRect();
    const actionsRect = element.querySelector('.floor-edit-actions').getBoundingClientRect();
    const drawingRect = stageElement.querySelector('.floor-edit-drawing').getBoundingClientRect();
    const gridRect = stageElement.querySelector('.floor-edit-drawing [aria-label^="グリッド："]').getBoundingClientRect();
    const actionButtons = [...element.querySelectorAll('.floor-edit-actions button')];
    const actionButtonRects = actionButtons.map(actionButton => actionButton.getBoundingClientRect());
    const descriptionRect = descriptionElement.getBoundingClientRect();
    const toolButtons = [...toolsElement.querySelectorAll('.floor-edit-toolbar[aria-label="図面の編集方法"] > button')];
    const toolButtonRects = toolButtons.map(toolButton => toolButton.getBoundingClientRect());
    const metadataRect = toolsElement.querySelector('.drawing-metadata-panel').getBoundingClientRect();
    const displaySettingsRect = toolsElement.querySelector('.drawing-display-settings').getBoundingClientRect();
    const roomButtonRect = toolsElement.querySelector('[aria-label="図面の編集方法"] button[aria-label="部屋を登録"]').getBoundingClientRect();
    const undoButtonRect = toolsElement.querySelector('[aria-label="図面の編集方法"] button[aria-label="元に戻す"]').getBoundingClientRect();
    return {
      toolsPosition: getComputedStyle(toolsElement).position,
      editorWidth: editorRect.width,
      stageWidth: stageRect.width,
      stageHeight: stageRect.height,
      toolbarHeight: toolbarRect.height,
      toolbarScrollHeight: toolbarElement.scrollHeight,
      toolbarClientHeight: toolbarElement.clientHeight,
      stageFillsEditor: Math.abs(stageRect.left - editorRect.left) < 2 && stageRect.width >= editorRect.width - 16,
      actionsAtStageTopRight: actionsRect.top >= stageRect.top && actionsRect.top <= stageRect.top + 8
        && actionsRect.right <= stageRect.right && Math.abs(actionsRect.right - (stageRect.right - 8)) < 2,
      noticeAboveGrid: noticeRect.bottom <= gridRect.top,
      noticeGridGap: gridRect.top - noticeRect.bottom,
      drawingHeight: drawingRect.height,
      statusGap: descriptionRect.top - drawingRect.bottom,
      actionsVertical: getComputedStyle(element.querySelector('.floor-edit-actions')).flexDirection === 'column'
        && actionButtonRects.every((rect, index) => index === 0
          || Math.abs(rect.left - actionButtonRects[0].left) < 1 && rect.top > actionButtonRects[index - 1].top),
      actionGaps: actionButtonRects.slice(1).map((rect, index) => rect.top - actionButtonRects[index].bottom),
      actionsBorder: getComputedStyle(element.querySelector('.floor-edit-actions')).borderTopWidth,
      actionIcons: [...element.querySelectorAll('.floor-edit-actions .drawing-action-icon')]
        .filter(icon => getComputedStyle(icon).display !== 'none').length,
      actionLabelsHidden: [...element.querySelectorAll('.floor-edit-actions .drawing-action-label')]
        .every(label => getComputedStyle(label).display === 'none'),
      toolbarBelowHeader: toolbarRect.top >= toolsElement.querySelector('.drawing-tools-header').getBoundingClientRect().bottom,
      toolbarWithinDrawing: toolbarRect.left >= stageRect.left && toolbarRect.right <= stageRect.right
        && toolbarRect.top >= stageRect.top && toolbarRect.bottom <= stageRect.bottom,
      toolbarBorder: getComputedStyle(toolsElement.querySelector('.floor-edit-toolbar')).borderTopWidth,
      toolbarVertical: toolButtonRects.every((rect, index) => index === 0
        || Math.abs(rect.left - toolButtonRects[0].left) < 1 && rect.top > toolButtonRects[index - 1].top),
      toolbarUniform: toolButtonRects.every(rect =>
        Math.abs(rect.width - metadataRect.width) < 1 && Math.abs(rect.height - metadataRect.height) < 1),
      roomToDisplayGap: displaySettingsRect.top - roomButtonRect.bottom,
      displayToUndoGap: undoButtonRect.top - displaySettingsRect.bottom,
      toolbarGaps: [
        ...toolButtonRects.slice(1, 7).map((rect, index) => rect.top - toolButtonRects[index].bottom),
        toolButtonRects[8].top - toolButtonRects[7].bottom,
      ],
      noticeToRightOfMetadata: noticeRect.left >= summaryRect.right
        && Math.abs((noticeRect.top + noticeRect.height / 2) - (summaryRect.top + summaryRect.height / 2)) < 8,
      noticeWithinViewport: noticeRect.right <= window.innerWidth,
      stageLeft: stageRect.left,
      iconButtons: toolButtons.filter(toolButton => toolButton.querySelector('.drawing-tool-icon')).length,
      labelsHidden: toolButtons.every(toolButton => getComputedStyle(toolButton.querySelector('.drawing-tool-label')).display === 'none'),
      iconVisible: getComputedStyle(button.querySelector('.drawing-tool-icon')).display !== 'none',
      metadataIconVisible: getComputedStyle(summary.querySelector('.drawing-tool-icon')).display !== 'none',
      metadataLabelHidden: getComputedStyle(summary.querySelector('.drawing-tool-label')).display === 'none',
      metadataWidth: metadataRect.width,
      metadataHeight: metadataRect.height,
      buttonWidth: button.getBoundingClientRect().width,
      buttonHeight: button.getBoundingClientRect().height,
      descriptionPosition: getComputedStyle(descriptionElement).position,
      descriptionVisibleInTools: descriptionRect.top >= toolsRect.top && descriptionRect.bottom <= toolsRect.bottom,
    };
  });

  expect(layout.toolsPosition).toBe('absolute');
  expect(layout.stageFillsEditor, JSON.stringify(layout)).toBe(true);
  expect(layout.actionsAtStageTopRight).toBe(true);
  expect(layout.noticeAboveGrid, JSON.stringify(layout)).toBe(true);
  expect(layout.actionsVertical).toBe(true);
  expect(layout.actionsBorder).toBe('0px');
  expect(layout.actionIcons).toBe(2);
  expect(layout.actionLabelsHidden).toBe(true);
  const previewText = editor.locator('.floor-edit-actions [aria-label="図面から3Dを表示"] .drawing-action-3d-label');
  await expect(previewText).toHaveText('3D');
  await expect(previewText).toBeVisible();
  expect(layout.toolbarBelowHeader, JSON.stringify(layout)).toBe(true);
  expect(layout.toolbarWithinDrawing).toBe(true);
  expect(layout.toolbarBorder).toBe('0px');
  expect(layout.toolbarVertical).toBe(true);
  expect(layout.toolbarUniform).toBe(true);
  expect(layout.roomToDisplayGap).toBeCloseTo(6, 0);
  expect(layout.displayToUndoGap).toBeCloseTo(6, 0);
  expect(layout.toolbarGaps.every(gap => Math.abs(gap - 6) < 0.5)).toBe(true);
  expect(layout.actionGaps.every(gap => Math.abs(gap - 6) < 0.5)).toBe(true);
  expect(layout.noticeToRightOfMetadata, JSON.stringify(layout)).toBe(true);
  expect(layout.noticeWithinViewport).toBe(true);
  expect(layout.toolbarScrollHeight, JSON.stringify(layout)).toBeLessThanOrEqual(layout.toolbarClientHeight);
  expect(layout.iconButtons).toBe(9);
  expect(layout.labelsHidden).toBe(true);
  expect(layout.iconVisible).toBe(true);
  expect(layout.metadataIconVisible).toBe(true);
  expect(layout.metadataLabelHidden).toBe(true);
  expect(layout.buttonWidth).toBe(layout.metadataWidth);
  expect(layout.buttonHeight).toBe(layout.metadataHeight);
  expect(layout.descriptionPosition).toBe('absolute');
  expect(layout.descriptionVisibleInTools).toBe(true);
  expect(layout.statusGap).toBeGreaterThanOrEqual(-28);
  expect(layout.statusGap).toBeLessThanOrEqual(-20);

  const statusTop = await description.evaluate(element => element.getBoundingClientRect().top);
  await tools.getByRole('button', { name: '距離を測る', exact: true }).click();
  expect(await tools.getByRole('button', { name: '距離を測る', exact: true }).evaluate(button =>
    getComputedStyle(button).outlineStyle)).toBe('none');
  const measurement = tools.locator('.drawing-annotation-tools').filter({ has: page.locator('.drawing-panel-help') });
  await expect(measurement).toBeVisible();
  const instruction = measurement.locator('.drawing-panel-help');
  await expect(instruction).toContainText('距離を測る：図面上を2回タップして距離を確認します。');
  await expect(measurement.locator('output')).toHaveText('1点目をタップしてください。');
  let formLayout = await measurement.evaluate(element => ({
    bottom: element.getBoundingClientRect().bottom,
    top: element.getBoundingClientRect().top,
    right: element.getBoundingClientRect().right,
    complete: element.scrollHeight <= element.clientHeight,
    stageTop: element.closest('.drawing-editor').querySelector('.drawing-stage').getBoundingClientRect().top,
    drawingBottom: element.closest('.drawing-editor').querySelector('.floor-edit-drawing').getBoundingClientRect().bottom,
    drawingHeight: element.closest('.drawing-editor').querySelector('.floor-edit-drawing').getBoundingClientRect().height,
  }));
  expect(formLayout.top).toBeGreaterThanOrEqual(formLayout.stageTop);
  expect(formLayout.top).toBeCloseTo(statusTop, 0);
  expect(formLayout.drawingHeight).toBeCloseTo(layout.drawingHeight, 0);
  expect(formLayout.complete).toBe(true);
  expect(formLayout.right).toBeLessThanOrEqual(390);

  await tools.getByRole('button', { name: '部屋を登録', exact: true }).click();
  const registration = tools.locator('.drawing-room-registration');
  await expect(registration).toBeVisible();
  const roomNameInput = registration.getByLabel('部屋名', { exact: true });
  const roomNameInputBounds = await roomNameInput.boundingBox();
  expect(roomNameInputBounds.height).toBeGreaterThanOrEqual(48);
  expect(roomNameInputBounds.height).toBeLessThan(64);
  await expect(description).toContainText('部屋を登録：');
  await expect(description).toContainText('タップ');
  const registrationStack = await editor.evaluate(element => {
    const status = element.querySelector('.drawing-tools > p[role="status"]').getBoundingClientRect();
    const registration = element.querySelector('.drawing-room-registration').getBoundingClientRect();
    const drawing = element.querySelector('.floor-edit-drawing').getBoundingClientRect();
    return {
      statusTop: status.top,
      statusBottom: status.bottom,
      registrationTop: registration.top,
      drawingBottom: drawing.bottom,
    };
  });
  expect(registrationStack.statusTop - registrationStack.drawingBottom).toBeGreaterThanOrEqual(-28);
  expect(registrationStack.statusTop - registrationStack.drawingBottom).toBeLessThanOrEqual(-20);
  expect(registrationStack.statusBottom).toBeLessThanOrEqual(registrationStack.registrationTop);
  expect(registrationStack.registrationTop - registrationStack.statusBottom).toBeLessThanOrEqual(16);
  formLayout = await registration.evaluate(element => ({
    bottom: element.getBoundingClientRect().bottom,
    top: element.getBoundingClientRect().top,
    right: element.getBoundingClientRect().right,
    width: element.getBoundingClientRect().width,
    stageTop: element.closest('.drawing-editor').querySelector('.drawing-stage').getBoundingClientRect().top,
    stageBottom: element.closest('.drawing-editor').querySelector('.drawing-stage').getBoundingClientRect().bottom,
    toolsOverflow: getComputedStyle(element.parentElement).overflow,
    editorOverflow: getComputedStyle(element.closest('.drawing-editor')).overflow,
    drawingBottom: element.closest('.drawing-editor').querySelector('.floor-edit-drawing').getBoundingClientRect().bottom,
    drawingHeight: element.closest('.drawing-editor').querySelector('.floor-edit-drawing').getBoundingClientRect().height,
  }));
  expect(formLayout.top).toBeGreaterThanOrEqual(formLayout.stageTop);
  expect(formLayout.top).toBeGreaterThanOrEqual(formLayout.drawingBottom);
  expect(formLayout.toolsOverflow).toBe('visible');
  expect(formLayout.editorOverflow).toBe('visible');
  expect(formLayout.bottom).toBeLessThanOrEqual(formLayout.stageBottom);
  expect(formLayout.stageBottom - formLayout.bottom).toBeGreaterThanOrEqual(10);
  expect(formLayout.stageBottom - formLayout.bottom).toBeLessThanOrEqual(14);
  expect(formLayout.drawingHeight).toBeCloseTo(layout.drawingHeight, 0);
  expect(formLayout.width).toBeGreaterThanOrEqual(300);
  expect(formLayout.right).toBeLessThanOrEqual(390);
  const submitBounds = await registration.getByRole('button', { name: 'この部屋を登録' }).boundingBox();
  expect(submitBounds).not.toBeNull();
  expect(submitBounds.y + submitBounds.height).toBeLessThanOrEqual(formLayout.bottom);

  await tools.getByRole('button', { name: '選択・線や頂点を動かす', exact: true }).click();
  await editor.getByRole('button', { name: '部屋1：居間を選択', exact: true }).press('Enter');
  const annotationEditor = tools.locator('form.drawing-annotation-tools');
  await expect(annotationEditor).toBeVisible();
  const stackedPanels = await editor.evaluate(element => {
    const status = element.querySelector('.drawing-tools > p[role="status"]').getBoundingClientRect();
    const panel = element.querySelector('.drawing-tools > form.drawing-annotation-tools').getBoundingClientRect();
    const drawing = element.querySelector('.floor-edit-drawing').getBoundingClientRect();
    return { statusTop: status.top, statusBottom: status.bottom, panelTop: panel.top, drawingBottom: drawing.bottom };
  });
  expect(stackedPanels.statusTop - stackedPanels.drawingBottom).toBeGreaterThanOrEqual(-28);
  expect(stackedPanels.statusTop).toBeLessThanOrEqual(stackedPanels.drawingBottom);
  expect(stackedPanels.statusBottom).toBeLessThanOrEqual(stackedPanels.panelTop);
  const displaySettings = tools.locator('.drawing-display-settings');
  const settingsSummary = displaySettings.locator('summary');
  await settingsSummary.click();
  await expect(displaySettings).toHaveAttribute('open', '');
  const anchor = await settingsSummary.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
  const settingsPanel = displaySettings.locator('.drawing-display-panel');
  await expect(settingsPanel).toBeVisible();
  await expect(settingsPanel.getByRole('combobox', { name: '登録した部屋', exact: true })).toHaveValue('room-label');
  const settingsSize = await displaySettings.boundingBox();
  expect(settingsSize.width).toBe(layout.metadataWidth);
  expect(settingsSize.height).toBe(layout.metadataHeight);
  const iconAlignment = await settingsSummary.evaluate(element => {
    const button = element.getBoundingClientRect();
    const icon = element.querySelector('.drawing-tool-icon').getBoundingClientRect();
    return {
      horizontal: Math.abs(button.left + button.width / 2 - (icon.left + icon.width / 2)),
      vertical: Math.abs(button.top + button.height / 2 - (icon.top + icon.height / 2)),
    };
  });
  expect(iconAlignment.horizontal, JSON.stringify(iconAlignment)).toBeLessThan(1);
  expect(iconAlignment.vertical, JSON.stringify(iconAlignment)).toBeLessThan(1);
  const settingsLayout = await settingsPanel.evaluate((element, anchorPoint) => {
    const groups = [...element.querySelectorAll('.floor-underlay-controls')];
    const bounds = element.getBoundingClientRect();
    const summary = element.parentElement.querySelector('summary');
    return {
      groups: groups.length,
      position: getComputedStyle(element).position,
      width: bounds.width,
      left: bounds.left,
      top: bounds.top,
      right: bounds.right,
      height: bounds.height,
      adjacentGap: Math.min(
        Math.abs(bounds.left - (anchorPoint.x + anchorPoint.width + 6)),
        Math.abs(anchorPoint.x - bounds.right - 6),
      ),
      indicator: getComputedStyle(summary, '::after').content,
      toolbarRight: element.closest('.drawing-tools').getBoundingClientRect().right,
      viewportWidth: window.innerWidth,
      noHorizontalOverflow: groups.every(group => group.scrollWidth <= group.clientWidth),
      annotationColumns: getComputedStyle(groups[1]).gridTemplateColumns.split(' ').length,
    };
  }, anchor);
  expect(settingsLayout.groups).toBe(2);
  expect(settingsLayout.position).toBe('fixed');
  expect(settingsLayout.width).toBeLessThanOrEqual(180);
  expect(settingsLayout.adjacentGap).toBeLessThan(1);
  expect(settingsLayout.top).toBeLessThanOrEqual(anchor.y + 1);
  expect(settingsLayout.top + settingsLayout.height).toBeGreaterThanOrEqual(anchor.y);
  expect(settingsLayout.right).toBeLessThanOrEqual(settingsLayout.viewportWidth);
  expect(settingsLayout.indicator).toBe('none');
  expect(settingsLayout.noHorizontalOverflow).toBe(true);
  expect(settingsLayout.annotationColumns).toBe(1);

  await settingsPanel.getByRole('checkbox', { name: '部屋名を表示' }).click();
  await expect(displaySettings).toHaveAttribute('open', '');
  await editor.locator('.floor-edit-drawing').click({ position: { x: 4, y: 4 } });
  await expect(displaySettings).not.toHaveAttribute('open', '');
  await expect(settingsPanel).not.toBeVisible();

  const metadataPanel = tools.locator('.drawing-metadata-panel');
  await metadataPanel.locator('summary').click();
  await expect(metadataPanel).toHaveAttribute('open', '');
  await metadataPanel.getByRole('textbox', { name: '図面名' }).click();
  await expect(metadataPanel).toHaveAttribute('open', '');
  await editor.locator('.floor-edit-drawing').click({ position: { x: 4, y: 4 } });
  await expect(metadataPanel).not.toHaveAttribute('open', '');

  const sourceTools = page.locator('.drawing-source-tools');
  await sourceTools.locator(':scope > summary').click();
  await expect(sourceTools).toHaveAttribute('open', '');
  const sourcePanel = sourceTools.locator('.drawing-source-panel');
  const expectPanelToFitContent = async minimumBottomGap => {
    if (page.viewportSize().width > 720) return;
    const bounds = await sourcePanel.evaluate(panel => ({
      bottomGap: window.innerHeight - panel.getBoundingClientRect().bottom,
      overflowY: getComputedStyle(panel).overflowY,
    }));
    expect(bounds.overflowY).toBe('auto');
    expect(bounds.bottomGap).toBeGreaterThan(minimumBottomGap);
  };
  await expect(sourcePanel).toHaveAttribute('data-source-mode', 'all');
  await expect(sourcePanel.locator('.drawing-new')).toBeHidden();
  await expect(sourcePanel.locator('.floor-import')).toBeHidden();
  await expectPanelToFitContent(120);
  const sourceButtons = sourcePanel.locator('button.sharing-button:visible');
  const sourceButtonHeights = await sourceButtons.evaluateAll(buttons =>
    buttons.map(button => button.getBoundingClientRect().height));
  expect(sourceButtonHeights).toHaveLength(3);
  expect(Math.max(...sourceButtonHeights) - Math.min(...sourceButtonHeights)).toBeLessThanOrEqual(1);
  expect(Math.max(...sourceButtonHeights)).toBeLessThanOrEqual(40);
  const panelSpacing = await sourcePanel.evaluate(panel => ({
    sectionGap: getComputedStyle(panel).rowGap,
    fileActionGap: getComputedStyle(panel.querySelector('.drawing-file-actions')).rowGap,
  }));
  expect(panelSpacing).toEqual({ sectionGap: '6px', fileActionGap: '6px' });
  await sourcePanel.getByRole('button', { name: '閉じる', exact: true }).click();
  await page.getByRole('button', { name: '新しい図面を作成', exact: true }).click();
  await expect(sourcePanel).toHaveAttribute('data-source-mode', 'new');
  await expect(sourcePanel.locator('.drawing-new')).toBeVisible();
  await expectPanelToFitContent(120);
  await expect(sourcePanel.locator('.floor-import')).toBeHidden();
  await expect(sourcePanel.locator('.drawing-file-actions')).toBeHidden();
  if (page.viewportSize().width <= 720) {
    await sourcePanel.locator('.drawing-new > summary').click();
    await expect(sourcePanel.locator('.drawing-new')).toHaveAttribute('open', '');
  }
  const inputHeights = await sourcePanel.locator('.drawing-new input').evaluateAll(inputs =>
    inputs.map(input => input.getBoundingClientRect().height));
  expect(Math.max(...inputHeights)).toBeLessThanOrEqual(38);
  await sourcePanel.getByRole('button', { name: '閉じる', exact: true }).click();
  await page.getByRole('button', { name: '画像から取り込む', exact: true }).click();
  await expect(sourcePanel).toHaveAttribute('data-source-mode', 'import');
  await expect(sourcePanel.locator('.floor-import')).toBeVisible();
  await expect(sourcePanel.locator('.drawing-new')).toBeHidden();
  await expect(sourcePanel.locator('.drawing-file-actions')).toBeHidden();
  await expectPanelToFitContent(0);
  if (page.viewportSize().width <= 720) {
    await sourcePanel.locator('.floor-import > summary').click();
    await expect(sourcePanel.locator('.floor-import')).toHaveAttribute('open', '');
  }
  await expect(sourcePanel.locator('.floor-import > p').first()).toHaveText('画像を解析し、実測値か帖数で縮尺を調整します。');
  await page.locator('header .mobile-menu-toggle').click();
  await expect(sourceTools).not.toHaveAttribute('open', '');
});

test('スマホ図面モードで各ツールのタップ操作を使える', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const drawingPlan = { ...editablePlan, walls: [] };
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), drawingPlan);
  await page.goto('/mobile?layout=mobile');
  await expect(page.locator('.mobile-room-planner.is-drawing-mode')).toBeVisible();

  const editor = page.locator('.mobile-room-planner.is-drawing-mode .drawing-editor');
  const tools = editor.locator('.drawing-tools');
  const toolbar = tools.getByRole('group', { name: '図面の編集方法', exact: true });
  const drawing = editor.getByRole('group', { name: '下絵と間取りの編集図', exact: true });
  await expect(toolbar.getByRole('button', { name: '窓を追加', exact: true }).locator('svg')).toHaveClass(/lucide-grid2x2/);
  const tapPoint = async point => {
    const position = await drawing.evaluate((svg, [x, y]) => {
      const screenPoint = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      return { x: screenPoint.x, y: screenPoint.y };
    }, point);
    await page.touchscreen.tap(position.x, position.y);
  };
  const tapTool = async name => toolbar.getByRole('button', { name, exact: true }).tap();
  const undo = toolbar.getByRole('button', { name: '元に戻す', exact: true });
  const redo = toolbar.getByRole('button', { name: 'やり直す', exact: true });

  await tapTool('壁を追加');
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('壁を追加：2点をタップ');
  await tapPoint([2, 3]);
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('壁を追加：終点をタップ');
  await tapPoint([6, 3]);
  await expect(drawing.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();

  await tapTool('扉を追加');
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('扉を追加：同じ壁上を2点タップ');
  await tapPoint([2.5, 3]);
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('扉を追加：同じ壁上の終点をタップ');
  await tapPoint([3.5, 3]);
  await expect(drawing.getByRole('button', { name: '扉1を選択', exact: true })).toBeVisible();

  await tapTool('窓を追加');
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('窓を追加：同じ壁上を2点タップ');
  await tapPoint([4, 3]);
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('窓を追加：同じ壁上の終点をタップ');
  await tapPoint([5, 3]);
  await expect(drawing.getByRole('button', { name: '窓2を選択', exact: true })).toBeVisible();

  await tapTool('選択・線や頂点を動かす');
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('選択：壁や頂点をタップし、ドラッグで移動');
  await tapPoint([5.5, 3]);
  await expect(editor.getByRole('button', { name: '選択した壁を削除', exact: true })).toBeVisible();

  await tapTool('距離を測る');
  await expect(tools.locator('.drawing-panel-help')).toContainText('距離を測る：図面上を2回タップ');
  await tapPoint([5, 4]);
  await expect(tools.locator('.drawing-annotation-tools output')).toHaveText('2点目をタップしてください。');
  await tapPoint([6, 4]);
  await expect(tools.getByText('計測距離：1.00 m', { exact: true })).toBeVisible();

  await tapTool('線を消す');
  await expect(tools.locator(':scope > p[role="status"]')).toContainText('線を消す：削除する壁をタップ');
  await tapPoint([5.5, 3]);
  await expect(drawing.getByRole('button', { name: '壁1を選択', exact: true })).toHaveCount(0);
  await expect(undo).toBeEnabled();
  await undo.tap();
  await expect(drawing.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  await expect(redo).toBeEnabled();
  await redo.tap();
  await expect(drawing.getByRole('button', { name: '壁1を選択', exact: true })).toHaveCount(0);

  await tapTool('部屋を登録');
  await tools.getByRole('button', { name: '輪郭を描き直す', exact: true }).tap();
  for (const point of [[1, 4], [2, 4], [2, 5], [1, 5]]) await tapPoint(point);
  await tools.getByLabel('部屋名', { exact: true }).fill('スマホの部屋');
  await tools.getByRole('button', { name: 'この部屋を登録', exact: true }).tap();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.customPlan.annotations.rooms[0].name)).toBe('スマホの部屋');
  await tapTool('選択・線や頂点を動かす');
  await expect(drawing.getByRole('button', { name: '部屋1：スマホの部屋を選択', exact: true })).toBeVisible();
});

test('指定位置を中心にPC版の平面図を拡大・縮小できる', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await startWithEmptyRoom(page);
  await openLayout(page, '/planner?layout=desktop');
  await page.getByRole('button', { name: '平面図', exact: true }).click();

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

test('スマホ版は3Dでも家具を編集でき、一人称は閲覧専用で、メモを保存できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await expect(page).toHaveTitle('シンクテリア / スマホ版');
  await expect(page.locator('.mobile-room-planner')).toBeVisible();
  await expect(page.getByText('家具数')).toHaveCount(0);
  await expect(page.locator('.mobile-room-area')).toContainText('面積');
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
  await enterLayout(page);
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
  const catalog = page.locator('.sidebar.catalog-only');
  const properties = page.locator('.mobile-furniture-properties');
  await expect(catalog).toBeVisible();
  await expect(properties).toBeVisible();
  const undo = page.getByRole('button', { name: '元に戻す', exact: true });
  const redo = page.getByRole('button', { name: 'やり直す', exact: true });
  await expect(undo).toBeEnabled();
  const itemCount = () => page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.personal-room')).room.items.length);
  const before3dAdd = await itemCount();
  await addCatalogItem(page, 'フロアランプ');
  await expect.poll(itemCount).toBe(before3dAdd + 1);
  await undo.click();
  await expect.poll(itemCount).toBe(before3dAdd);
  await expect(redo).toBeEnabled();
  await redo.click();
  await expect.poll(itemCount).toBe(before3dAdd + 1);
  await page.getByRole('button', { name: '一人称', exact: true }).click();
  await expect(catalog).toBeHidden();
  await expect(properties).toBeHidden();
  await expect(undo).toHaveCount(0);
  await expect(redo).toHaveCount(0);
  await expect(page.getByRole('button', { name: '選択を削除' })).toHaveCount(0);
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
  const sourceActionButtons = page.locator('.drawing-source-actions .sharing-button');
  const sourceActionHeights = await sourceActionButtons.evaluateAll(buttons =>
    buttons.map(button => button.getBoundingClientRect().height));
  expect(sourceActionHeights).toHaveLength(2);
  expect(Math.max(...sourceActionHeights) - Math.min(...sourceActionHeights)).toBeLessThanOrEqual(1);
  expect(Math.max(...sourceActionHeights)).toBeLessThanOrEqual(40);
});

test('図面モードの編集操作と保存ボタンをスマホ幅で押しやすく配置する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await page.setViewportSize({ width: 320, height: 780 });
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();

  await expect(page.getByRole('region', { name: '図面の編集' })).toBeVisible();
  const methods = page.locator('.floor-edit-toolbar[aria-label="図面の編集方法"] button');
  await expect(methods).toHaveCount(10);
  await expect(methods.filter({ hasText: '距離を測る' })).toBeVisible();
  await expect(methods.filter({ hasText: '部屋を登録' })).toBeVisible();
  const methodHeights = await methods.evaluateAll(buttons =>
    buttons.map(button => button.getBoundingClientRect().height));
  expect(Math.min(...methodHeights)).toBeGreaterThanOrEqual(36);

  const actions = page.locator('.drawing-editor .floor-edit-actions button');
  await expect(actions).toHaveCount(2);
  const actionHeights = await actions.evaluateAll(buttons =>
    buttons.map(button => button.getBoundingClientRect().height));
  expect(Math.min(...actionHeights)).toBeGreaterThanOrEqual(44);
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('選択中の床編集ボタンをスマホ画面の下部に横並びで表示する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await page.setViewportSize({ width: 393, height: 852 });
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  const floor = page.getByRole('button', { name: '床1を選択', exact: true });
  await floor.focus();
  await page.keyboard.press('Enter');

  const actions = page.locator('.drawing-editor .drawing-selection-actions');
  const buttons = actions.getByRole('button');
  await expect(buttons).toHaveCount(2);
  await expect(actions).toHaveCSS('display', 'flex');
  const bounds = await buttons.evaluateAll(elements =>
    elements.map(button => button.getBoundingClientRect().toJSON()));
  expect(bounds[0].y).toBeCloseTo(bounds[1].y, 0);
  for (const box of bounds) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(393);
    expect(box.y + box.height).toBeLessThanOrEqual(852);
  }
});

test('スマホ版図面モードでは表示操作を隠し、図面と保存操作を画面内に収める', async ({ page }) => {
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
    await expect(page.locator('.drawing-view-controls')).toBeHidden();
    await expect(page.getByRole('button', { name: '方位を設定', exact: true })).toBeVisible();

    for (const name of ['図面を保存', '図面から3Dを表示']) {
      const bounds = await page.getByRole('button', { name, exact: true }).boundingBox();
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    }
  }
});

test('スマホ版の図面保存警告を編集図の近くに表示する', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  const drawingBounds = await page.locator('.floor-edit-drawing [aria-label^="グリッド："]').boundingBox();
  expect(warningBounds).not.toBeNull();
  expect(drawingBounds).not.toBeNull();
  expect(warningBounds.y + warningBounds.height).toBeLessThanOrEqual(drawingBounds.y);
  const header = await page.locator('.drawing-tools-header').boundingBox();
  expect(warningBounds.x).toBeGreaterThanOrEqual(header.x);
  expect(warningBounds.x + warningBounds.width).toBeLessThanOrEqual(header.x + header.width);
  expect(drawingBounds.y - warningBounds.y - warningBounds.height).toBeLessThanOrEqual(header.height + 8);
});


test('スマホの新しい図面UIでサイズ補正・素材設定・方位を開閉できる', async ({ page }) => {
  await startWithEmptyRoom(page);
  await openLayout(page, '/mobile?layout=mobile');
  await page.getByRole('button', { name: 'メニューを開く' }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const toolbar = page.getByRole('group', { name: '図面の編集方法', exact: true });
    const toggle = page.getByRole('button', { name: '図面全体のサイズを補正', exact: true });
    const north = toolbar.getByRole('button', { name: '方位を設定', exact: true });
    const displaySettings = toolbar.locator('.drawing-display-settings > summary');
    await expect(north).toBeVisible();
    await expect(displaySettings).toBeVisible();
    await expect(toolbar.locator('.drawing-surface-panel')).toBeVisible();
    await expect(toggle).toBeVisible();
    await expect(toggle.locator('svg').first()).toHaveClass(/lucide-scaling/);
    await expect(toolbar.getByRole('button', { name: '距離を測る', exact: true }).locator('svg')).toHaveClass(/lucide-ruler/);
    const northBounds = await north.boundingBox(), displaySettingsBounds = await displaySettings.boundingBox();
    expect(displaySettingsBounds.y).toBeGreaterThan(northBounds.y);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const calibration = page.getByRole('region', { name: '図面全体のサイズ補正', exact: true });
    await expect(calibration.getByLabel('実測した長さ (m)', { exact: true })).toBeVisible();
    const bounds = await calibration.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(calibration).toHaveCount(0);
    const surfacePanel = page.locator('.drawing-surface-panel');
    await surfacePanel.locator(':scope > summary').click();
    await expect(surfacePanel.getByLabel('床の画像を取り込む', { exact: true })).toBeAttached();
    await expect(surfacePanel.getByRole('combobox', { name: '床', exact: true })).toBeVisible();
    await surfacePanel.locator(':scope > summary').click();
    await page.getByRole('button', { name: '方位を設定', exact: true }).click();
    await expect(page.getByRole('slider', { name: '北の方向', exact: true })).toBeVisible();
    await page.getByRole('slider', { name: '北の方向', exact: true }).press('Escape');
    await expect(page.getByRole('region', { name: '北の方向の設定' })).toHaveCount(0);
  }
});
