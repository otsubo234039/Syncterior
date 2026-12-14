import { acceptChange, addCatalogItem, openLayout, reloadLayout } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';

const KEY = 'syncterior.personal-room';
const count = page => page.locator('.room-metrics > div').filter({ hasText: '家具数' }).locator('strong');
const saving = page => page.getByRole('region', { name: '個人配置の保存' });
const saved = page => page.evaluate(key => localStorage.getItem(key), KEY);

test('個人編集を再読み込みと別タブで復元し、保存だけを消去して次の編集から再保存できる', async ({ page, context }) => {
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await page.getByLabel('前後位置 (Z)').fill('1.5');
  await page.getByLabel('左右位置 (X)').fill('0.7');
  await page.getByLabel('家具の色').fill('#123456');
  await page.getByRole('button', { name: '90° 回転' }).click();
  await expect(saving(page)).toContainText('保存しました');
  const raw = await saved(page);
  const data = JSON.parse(raw);
  expect(data.version).toBe(1);
  expect(Object.keys(data.room).sort()).toEqual(['items', 'memo', 'planKey']);
  expect(data.room.memo).toBe('');
  const desk = data.room.items.find(item => item.type === 'desk');
  expect(desk).toMatchObject({ x: .7, z: 1.5, color: '#123456', rot: Math.PI / 2 });
  await reloadLayout(page);
  await expect(page.getByRole('heading', { name: 'ワンルーム' })).toBeVisible();
  await expect(count(page)).toContainText('5');
  await expect(saving(page)).toContainText('復元しました');
  await expect(page.getByRole('heading', { name: '家具を選択してください' })).toBeVisible();
  expect(await saved(page)).toBe(raw);
  const tab = await context.newPage();
  try {
    await openLayout(tab, '/planner?layout=desktop');
    await expect(tab.getByRole('heading', { name: 'ワンルーム' })).toBeVisible();
    await expect(count(tab)).toContainText('5');
  } finally { await tab.close(); }
  await page.getByRole('button', { name: '保存した個人配置を消去', exact: true }).click();
  await acceptChange(page, '保存した個人配置を消去');
  expect(await saved(page)).toBe(null);
  await expect(count(page)).toContainText('5');
  await expect(saving(page)).toContainText('保存データを削除しました。画面の配置は残ります。');
  await reloadLayout(page);
  await expect(page.getByRole('heading', { name: 'ワンルーム' })).toBeVisible();
  await expect(count(page)).toContainText('4');
  expect(await saved(page)).toBe(null);
  await addCatalogItem(page, 'デスク');
  await expect(saving(page)).toContainText('保存しました');
  expect(JSON.parse(await saved(page)).room.items).toHaveLength(5);
});

test('破損した個人保存は案内して初期配置を表示し、編集すると有効な保存へ更新する', async ({ page }) => {
  await openLayout(page, '/planner');
  await page.evaluate(key => localStorage.setItem(key, '{broken'), KEY);
  await reloadLayout(page);
  await expect(saving(page)).toContainText('読み込めませんでした');
  await expect(count(page)).toContainText('4');
  expect(await saved(page)).toBe('{broken');
  await addCatalogItem(page, 'デスク');
  await expect(saving(page)).toContainText('保存しました');
  await reloadLayout(page);
  await expect(count(page)).toContainText('5');
  await expect(saving(page)).toContainText('復元しました');
});

test('保存領域の読み書き・消去が拒否されても編集を続けられ、回復後に保存を再試行する', async ({ page }) => {
  await page.addInitScript(key => {
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (name, ...args) {
        if (name === key && !window.__allowPersonalStorage) throw new DOMException('Storage blocked', 'SecurityError');
        return original.call(this, name, ...args);
      };
    }
  }, KEY);
  await openLayout(page, '/planner');
  await expect(saving(page)).toContainText('読み込めませんでした');
  await addCatalogItem(page, 'デスク');
  await expect(count(page)).toContainText('5');
  await expect(saving(page)).toContainText('保存できませんでした');
  await page.getByRole('button', { name: '保存した個人配置を消去', exact: true }).click();
  await acceptChange(page, '保存した個人配置を消去');
  await expect(saving(page)).toContainText('消去できませんでした');
  await expect(count(page)).toContainText('5');
  await page.evaluate(() => { window.__allowPersonalStorage = true; });
  await addCatalogItem(page, 'ダイニングチェア');
  await expect(count(page)).toContainText('6');
  await expect(saving(page)).toContainText('保存しました');
  expect(JSON.parse(await saved(page)).room.items).toHaveLength(6);
});


test('共有リンクは個人配置を送信せず、共有の確定・未確定操作と退出でも個人保存を上書きしない', async ({ page, request }) => {
  let blockOperations = false;
  const sentActions = [];
  await page.routeWebSocket(/\/api/, ws => {
    const server = ws.connectToServer();
    ws.onMessage(message => {
      try {
        const parsed = JSON.parse(String(message));
        if (parsed.action === 'createRoom' || parsed.action === 'sendOperation') {
          sentActions.push(parsed.action);
        }
        if (blockOperations && parsed.action === 'sendOperation') {
          ws.close();
          return;
        }
      } catch {
        // ignore
      }
      server.send(message);
    });
  });

  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  const personal = await saved(page);
  const response = await request.post('/api/rooms', { data: { planKey: 'studio', items: [] } });
  expect(response.ok()).toBe(true);
  const shared = await response.json();
  await openLayout(page, `/planner?room=${shared.id}`);
  await expect(page.locator('.sharing-summary')).toContainText('共同編集中');
  await expect(count(page)).toContainText('0');
  await expect(saving(page)).toHaveCount(0);
  expect(sentActions).toEqual([]);
  expect(await saved(page)).toBe(personal);
  await addCatalogItem(page, 'デスク');
  await expect(page.locator('.sharing-summary')).toContainText('変更は同期済み');
  await expect(count(page)).toContainText('1');
  expect(await saved(page)).toBe(personal);
  blockOperations = true;
  await page.getByLabel('左右位置 (X)').fill('0.5');
  await expect(page.locator('.sharing-summary')).toContainText('再接続中');
  expect(await saved(page)).toBe(personal);
  await page.getByRole('button', { name: '未送信の変更を破棄して退出' }).click();
  await acceptChange(page, '変更を破棄して退出');
  await expect(page.getByRole('button', { name: '部屋を共有', exact: true })).toBeEnabled();
  await expect(page.locator('.sharing-summary')).toHaveCount(0);
  await expect(count(page)).toContainText('1');
  expect(await saved(page)).toBe(personal);
  await reloadLayout(page);
  await expect(page.getByRole('heading', { name: 'ワンルーム' })).toBeVisible();
  await expect(count(page)).toContainText('5');
  await expect(saving(page)).toContainText('復元しました');
});