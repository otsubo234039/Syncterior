import { newDrawing } from '../src/features/room-planner/utils/drawing-document.js';
import { test, expect } from './fixtures/test.js';
import { addCatalogItem, openLayout, openImageImport, startWithEmptyRoom, acceptChange } from './fixtures/workspace.js';
import { pickEditPoint } from './fixtures/plan-edit.js';
import { fileURLToPath } from 'node:url';

const modal = page => page.locator('.change-confirmation');
const personal = page => page.evaluate(() => localStorage.getItem('syncterior.personal-room'));

test('保存した配置の読込を取り消すと現在の配置と選択済みの保存候補を維持する', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '名前付き保存はPC版だけの操作です');
  await startWithEmptyRoom(page); await openLayout(page);
  await addCatalogItem(page, 'デスク');
  await page.getByRole('button', { name: '名前を付けて配置を保存', exact: true }).click();
  await page.getByLabel('配置の名前', { exact: true }).fill('保存した机');
  await page.getByRole('button', { name: 'この名前で保存', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('家具の色').fill('#123456');
  const before = await personal(page);
  await page.getByRole('button', { name: '保存した配置を読み込む', exact: true }).click();
  await page.getByRole('radio', { name: /保存した机/ }).check();
  await page.getByRole('button', { name: '選択した配置を読み込む', exact: true }).click();
  await modal(page).getByRole('button', { name: 'キャンセル', exact: true }).click();
  expect(await personal(page)).toBe(before);
  await expect(page.getByRole('radio', { name: /保存した机/ })).toBeChecked();
  await page.getByRole('button', { name: '選択した配置を読み込む', exact: true }).click();
  await acceptChange(page, '配置を置き換えて読み込む');
  await expect.poll(async () => JSON.parse(await personal(page)).room.items[0].color).not.toBe('#123456');
});

test('共同編集の間取り変更は全員への影響を確認し、取消や確認中の同期後は送信しない', async ({ page, request }) => {
  const sentOperations = [];
  await page.routeWebSocket(/\/api/, ws => {
    const server = ws.connectToServer();
    ws.onMessage(message => {
      try {
        const parsed = JSON.parse(String(message));
        if (parsed.action === 'sendOperation') sentOperations.push(parsed);
      } catch {
        // ignore
      }
      server.send(message);
    });
  });

  const response = await request.post('/api/rooms', { data: { planKey: 'studio', items: [] } });
  const shared = await response.json();
  await openLayout(page, `/planner?room=${shared.id}`);
  await expect(page.locator('.sharing-summary')).toContainText('共同編集中');
  const selector = page.getByRole('combobox', { name: '間取り', exact: true });
  await selector.selectOption('family');
  await expect(modal(page)).toContainText('共同編集中の部屋全体が変わり、他の参加者にも反映されます');
  await page.keyboard.press('Escape');
  expect(sentOperations).toHaveLength(0);
  await selector.selectOption('family');
  const updated = await request.post(`/api/rooms/${shared.id}/operations`, {
    data: {
      id: 'confirmation-remote-memo', planVersion: shared.planVersion, operation: { type: 'set-memo', memo: '確認中に他の参加者が編集' },
    }
  });
  expect(updated.ok()).toBe(true);
  await expect(page.locator('textarea')).toHaveValue('確認中に他の参加者が編集');
  await acceptChange(page, '初期化して変更');
  expect(sentOperations).toHaveLength(0);
  await expect(selector).toHaveValue('studio');
  await selector.selectOption('family');
  await acceptChange(page, '初期化して変更');
  await expect.poll(async () => (await (await request.get(`/api/rooms/${shared.id}`)).json()).planKey).toBe('family');
  expect(sentOperations).toHaveLength(1);
  await expect(page.locator('.sharing-summary')).toContainText('変更は同期済み');
});

test('未送信の家具を持つ共同編集からの退出は取消で維持し、承認後だけ未確定の家具を捨てる', async ({ page, request }) => {
  let blockOperations = false;
  await page.routeWebSocket(/\/api/, ws => {
    const server = ws.connectToServer();
    ws.onMessage(message => {
      if (blockOperations) {
        try {
          const parsed = JSON.parse(String(message));
          if (parsed.action === 'sendOperation') {
            ws.close();
            return;
          }
        } catch {
          // ignore
        }
      }
      server.send(message);
    });
  });

  const response = await request.post('/api/rooms', { data: { planKey: 'studio', items: [] } });
  const shared = await response.json();
  await openLayout(page, `/planner?room=${shared.id}`);
  await expect(page.locator('.sharing-summary')).toContainText('共同編集中');
  const before = await personal(page);
  blockOperations = true;
  await addCatalogItem(page, 'デスク');
  await expect(page.locator('.sharing-summary')).toContainText('再接続中');
  await page.getByRole('button', { name: '未送信の変更を破棄して退出', exact: true }).click();
  await modal(page).getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'デスク', exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('room')).toBe(shared.id);
  await page.getByRole('button', { name: '未送信の変更を破棄して退出', exact: true }).click();
  await acceptChange(page, '変更を破棄して退出');
  await expect(page.locator('.sharing-summary')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'デスクを選択 (1)', exact: true })).toHaveCount(0);
  expect(await personal(page)).toBe(before);
});

test('スマホ版でも間取り変更の確認を画面内に表示し、取消で家具を保持する', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLayout(page, '/mobile?layout=mobile');
  await addCatalogItem(page, 'デスク');
  const before = await personal(page);
  await page.getByRole('combobox', { name: '間取り', exact: true }).selectOption('family');
  await expect(modal(page)).toBeVisible();
  const bounds = await modal(page).boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
  await page.screenshot({ path: test.info().outputPath('confirmation-mobile.png') });
  await page.keyboard.press('Escape');
  expect(await personal(page)).toBe(before);
});

test('画像解析後の図面への変換を取り消すと未保存の図面・履歴・配置を保つ', async ({ page }) => {
  await page.addInitScript(plan=>localStorage.setItem('syncterior.drawing',JSON.stringify({version:1,plan})),newDrawing());
  await page.goto('/planner');
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [1, 1]); await pickEditPoint(page, [7, 1]);
  const requests = [];
  page.on('request', req => { if (/opencv/.test(req.url())) requests.push(req.url()); });
  await openImageImport(page);
  await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL('./fixtures/floor-plans/monochrome.jpg', import.meta.url)));
  await expect(page.getByRole('status').filter({hasText:'解析できました。サイズを合わせてください。'})).toBeVisible();
  const before = await personal(page);
  await page.getByRole('button', {name:'図面へ変換',exact:true}).click();
  await expect(modal(page)).toContainText('未保存の図面・下絵・編集履歴が失われます');
  await modal(page).getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.getByRole('button', { name: '壁1を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeEnabled();
  expect(requests.length).toBeGreaterThan(0);
  expect(await personal(page)).toBe(before);
});

test('図面名の入力途中も新規作成前に確認し、取消で入力と保存内容を維持する', async ({ page }) => {
  await page.goto('/planner');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await page.locator('.drawing-metadata-panel > summary').click();
  await page.locator('.drawing-metadata-panel').getByLabel('図面名', { exact: true }).fill('入力途中の図面名');
  const before = await page.evaluate(() => localStorage.getItem('syncterior.drawing'));
  await page.getByRole('button', { name: '新しい図面を作成', exact: true }).click();
  await page.getByRole('button', { name: '新規作成', exact: true }).click();
  await expect(modal(page)).toBeVisible();
  await modal(page).getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.locator('.drawing-metadata-panel').getByLabel('図面名', { exact: true })).toHaveValue('入力途中の図面名');
  expect(await page.evaluate(() => localStorage.getItem('syncterior.drawing'))).toBe(before);
});
