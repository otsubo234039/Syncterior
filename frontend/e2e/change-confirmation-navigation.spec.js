import { test, expect } from './fixtures/test.js';
import { addCatalogItem, enterLayout, openLayout, openImageImport, startWithEmptyRoom, acceptChange } from './fixtures/workspace.js';
import { furnitureGlb } from '../src/features/room-planner/utils/__tests__/helpers/furniture-glb.js';
import { editablePlan, pickEditPoint } from './fixtures/plan-edit.js';

test('入力途中の図面名と高さをモード切替で維持し、保存後のページ移動では警告しない', async ({ page }) => {
  await page.goto('/planner');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await page.locator('.drawing-metadata-panel > summary').click();
  const metadata = page.locator('.drawing-metadata-panel');
  await metadata.getByLabel('図面名', { exact: true }).fill('入力途中の名前');
  await metadata.getByLabel('壁の高さ (m)', { exact: true }).fill('3.2');
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await expect(page.locator('.change-confirmation')).toHaveCount(0);
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await page.locator('.drawing-metadata-panel > summary').click();
  await expect(metadata.getByLabel('図面名', { exact: true })).toHaveValue('入力途中の名前');
  await expect(metadata.getByLabel('壁の高さ (m)', { exact: true })).toHaveValue('3.2');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('syncterior.drawing')).plan.name)).toBe('入力途中の名前');
  await page.getByRole('link', { name: 'ログイン', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('取り込み途中のモデルはモード変更の取消で名前と寸法を保ち、承認後だけ破棄する', async ({ page }) => {
  await startWithEmptyRoom(page); await openLayout(page);
  await page.locator('.furniture-importer > summary').click();
  await page.getByLabel('家具モデル（GLB）').setInputFiles({ name: '机.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from(furnitureGlb()) });
  await page.getByLabel('家具の名前', { exact: true }).fill('調整中の机');
  await page.locator('.furniture-importer').getByLabel('幅 (m)', { exact: true }).fill('1.3');
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await page.locator('.change-confirmation').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByLabel('家具の名前', { exact: true })).toHaveValue('調整中の机');
  await expect(page.locator('.furniture-importer').getByLabel('幅 (m)', { exact: true })).toHaveValue('1.3');
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await acceptChange(page, '入力を破棄して図面へ移動');
  await expect(page.getByRole('button', { name: '壁を追加', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await expect(page.getByLabel('家具の名前', { exact: true })).toHaveCount(0);
});

test('個人配置を保存できていない場合はページ移動と再読み込みの前に警告する', async ({ page }) => {
  await startWithEmptyRoom(page);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'syncterior.personal-room' && window.denyLayoutSave) throw new DOMException('拒否', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await openLayout(page);
  await page.evaluate(() => { window.denyLayoutSave = true; });
  await addCatalogItem(page, 'デスク');
  await expect(page.getByRole('region', { name: '個人配置の保存' })).toContainText('保存できません');
  await page.getByRole('link', { name: 'ランディングページへ移動' }).click();
  await expect(page.locator('.change-confirmation')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event); return event.defaultPrevented;
  })).toBe(true);
});

for (const [kind, label, preset] of [['floor', '床', 'tatami'], ['wall', '壁', 'gray']]) {
  test(`部屋ごとの${label}設定だけを変更して保存に失敗した場合も離脱を確認し、取消で設定を保持する`, async ({ page }) => {
    const plan = { ...editablePlan, annotations: {
      rooms: [{ id: 'living', name: 'リビング', points: [[1,1],[5,1],[5,4],[1,4]] }], dimensions: [],
    } };
    await page.addInitScript(plan => {
      localStorage.setItem('syncterior.personal-room', JSON.stringify({ version: 2,
        room: { planKey: 'custom', customPlan: plan, items: [] } }));
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'syncterior.personal-room' && window.denyLayoutSave) throw new DOMException('拒否', 'QuotaExceededError');
        return write.call(this, key, value);
      };
    }, plan);
    await openLayout(page);
    const unloadPrevented = () => page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event); return event.defaultPrevented;
    });
    expect(await unloadPrevented()).toBe(false);
    await page.evaluate(() => { window.denyLayoutSave = true; });
    const controls = page.getByRole('group', { name: '床・壁のテクスチャ', exact: true });
    await controls.getByRole('combobox', { name: '適用先', exact: true }).selectOption('living');
    await controls.getByRole('combobox', { name: label, exact: true }).selectOption(preset);
    await expect(page.getByRole('region', { name: '個人配置の保存' })).toContainText('保存できません');
    expect(await unloadPrevented()).toBe(true);
    await page.getByRole('link', { name: 'ランディングページへ移動' }).click();
    await expect(page.locator('.change-confirmation')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(controls.getByRole('combobox', { name: label, exact: true })).toHaveValue(preset);
    await page.getByLabel('間取り', { exact: true }).selectOption('studio');
    await expect(page.locator('.change-confirmation')).toContainText('間取りを変更しますか');
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('間取り', { exact: true })).toHaveValue('custom');
    await expect(controls.getByRole('combobox', { name: label, exact: true })).toHaveValue(preset);
    expect(await page.evaluate(kind => JSON.parse(localStorage.getItem('syncterior.personal-room')).surfaces?.rooms?.living?.[kind], kind)).toBeUndefined();
  });
}

test('図面へ変換する前の画像取り込みもモード変更の取消で補正入力を保持する', async ({ page }) => {
  await page.goto('/planner');
  await openImageImport(page);
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 150;
    const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, 200, 150);
    context.strokeStyle = '#000'; context.lineWidth = 5; context.strokeRect(25, 25, 150, 100);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles({ name: '取り込み中.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
  await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
  await page.getByLabel('測った一辺の長さ (m)', { exact: true }).fill('2.2');
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await expect(page.locator('.change-confirmation')).toContainText('図面へ変換する前の画像・解析結果・サイズ補正の内容が失われます');
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('測った一辺の長さ (m)', { exact: true })).toHaveValue('2.2');
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await acceptChange(page, '取り込みを中止して移動');
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '「図面へ変換」で編集を始められます。' })).toBeVisible();
});

test('共有開始を取り消すと作成中のモデル入力を保ち、承認後だけ共有APIへ送信する', async ({ page }) => {
  const createdRooms = [];
  await page.routeWebSocket(/\/api/, ws => {
    const server = ws.connectToServer();
    ws.onMessage(message => {
      try {
        const parsed = JSON.parse(String(message));
        if (parsed.action === 'createRoom') createdRooms.push(parsed);
      } catch {
        // ignore
      }
      server.send(message);
    });
  });

  await startWithEmptyRoom(page); await openLayout(page);
  await addCatalogItem(page, 'デスク');
  await page.locator('.furniture-importer > summary').click();
  await page.getByLabel('家具モデル（GLB）').setInputFiles({ name: '机.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from(furnitureGlb()) });
  await page.getByLabel('家具の名前', { exact: true }).fill('まだ配置していない机');
  await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
  await page.getByRole('button', { name: '共有リンクを作成', exact: true }).click();
  await page.locator('.change-confirmation').getByRole('button', { name: 'キャンセル', exact: true }).click();
  expect(createdRooms).toEqual([]);
  await page.getByRole('button', { name: '共有ダイアログを閉じる', exact: true }).click();
  await expect(page.getByLabel('家具の名前', { exact: true })).toHaveValue('まだ配置していない机');
  await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
  await page.getByRole('button', { name: '共有リンクを作成', exact: true }).click();
  await acceptChange(page, '入力を破棄して共有');
  await expect(page.locator('.sharing-summary')).toContainText('共同編集中');
  expect(createdRooms).toHaveLength(1);
  await page.getByRole('button', { name: '共有ダイアログを閉じる', exact: true }).click();
});
test('共同編集を開始しても画面内に残る未保存の図面を離脱警告で保護する', async ({ page }) => {
  await page.goto('/planner');
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  await enterLayout(page);
  await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
  await page.getByRole('button', { name: '共有リンクを作成', exact: true }).click();
  await expect(page.locator('.sharing-summary')).toContainText('共同編集中');
  expect(await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event); return event.defaultPrevented;
  })).toBe(true);
  await page.getByRole('button', { name: '共有ダイアログを閉じる', exact: true }).click();
});
test('共同編集を開始しても画面内に残る未保存の図面を離脱警告で保護する', async ({ page }) => {
  await page.goto('/planner');
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  await enterLayout(page);
  await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
  await page.getByRole('button', { name: '共有リンクを作成', exact: true }).click();
  await expect(page.locator('.sharing-summary')).toContainText('共同編集中');
  expect(await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event); return event.defaultPrevented;
  })).toBe(true);
  await page.getByRole('button', { name: '共有ダイアログを閉じる', exact: true }).click();
});