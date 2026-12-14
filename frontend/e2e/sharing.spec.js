import { addCatalogItem, openLayout } from './fixtures/workspace.js';
import { test, expect } from './fixtures/test.js';
import { verifySharedRoom } from './fixtures/shared-room-flow.js';

const count = page => page.locator('.room-metrics > div').filter({ hasText: '家具数' }).locator('strong');
async function share(page) {
  const mobileMenu = page.locator('.mobile-menu-toggle');
  if (await mobileMenu.count() && await mobileMenu.getAttribute('aria-expanded') !== 'true') await mobileMenu.click();
  await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
  await page.getByRole('button', { name: '共有リンクを作成', exact: true }).click();
  await expect(page.locator('.sharing-summary')).toContainText('共同編集中');
  return page.getByLabel('編集用リンク').inputValue();
}

test('共有リンクの作成時に自動コピーして通知し、確定済みの配置を保って退出できる', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:4173' });
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  const url = await share(page);
  expect(new URL(url).searchParams.get('room')).toMatch(/^[\w-]{32}$/);
  await page.bringToFront();
  await expect(page.locator('.share-success')).toContainText('共有リンクをコピーしました');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  await page.getByRole('button', { name: '共同編集から退出', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('button', { name: '部屋を共有', exact: true })).toBeEnabled();
  await expect(page.locator('.sharing-summary')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has('room')).toBe(false);
  await expect(count(page)).toContainText('5');
});

test('共同編集中は履歴操作を無効にして他の参加者の変更を巻き戻さない', async ({ page }) => {
  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeEnabled();
  await share(page);
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'やり直す', exact: true })).toBeDisabled();
  await expect(page.locator('.history-controls').getByRole('status')).toContainText('共同編集中の操作履歴は未対応');
  await expect(count(page)).toContainText('5');
  await page.getByRole('button', { name: '共同編集から退出', exact: true }).click();
  await expect(page.getByRole('button', { name: '元に戻す', exact: true })).toBeDisabled();
  await expect(count(page)).toContainText('5');
});

test('クリップボードへのアクセスが拒否された場合に手動コピーを案内する', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async () => { throw new Error('permission denied'); } },
  }));
  await openLayout(page, '/planner');
  const url = await share(page);
  await page.getByRole('button', { name: 'コピー', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('手動でコピー');
  const link = page.getByLabel('編集用リンク');
  await expect(link).toBeFocused();
  await expect(link).toHaveJSProperty('selectionStart', 0);
  await expect(link).toHaveJSProperty('selectionEnd', url.length);
});

test('2つのブラウザから同じ部屋に参加し、家具・間取り・参加人数が同期される', verifySharedRoom);

test('PC版でも部屋メモを表示して共有メモと同期し、スマホ版では共有中も編集できる', async ({ page, guestPage }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLayout(page, '/mobile?layout=mobile');
  await page.locator('.mobile-menu-toggle').click();
  await page.getByRole('button', { name: 'メモ', exact: true }).click();
  const mobileMemo = page.getByRole('textbox', { name: '部屋のメモ' });
  await mobileMemo.fill('家具の搬入経路を確認');
  const sharedUrl = await share(page);
  await page.getByRole('button', { name: '共有ダイアログを閉じる' }).click();
  await page.locator('.mobile-menu-toggle').click();
  await page.locator('.mobile-menu-toggle').click();
  await page.getByRole('button', { name: 'メモ', exact: true }).click();
  const desktopUrl = new URL(sharedUrl);
  desktopUrl.pathname = '/planner';
  desktopUrl.searchParams.set('layout', 'desktop');
  await guestPage.goto(desktopUrl.toString());
  const desktopMemo = guestPage.locator('.furniture-inspector').getByRole('textbox', { name: '部屋のメモ' });
  await expect(desktopMemo).toHaveValue('家具の搬入経路を確認');
  await expect(mobileMemo).toHaveValue('家具の搬入経路を確認');
  await mobileMemo.fill('家具の搬入経路を確認してから注文');
  await expect(mobileMemo).toHaveValue('家具の搬入経路を確認してから注文');
  await expect(desktopMemo).toHaveValue('家具の搬入経路を確認してから注文');
});

test('送信失敗時は編集を停止し、再接続後に未確定の操作を再送する', async ({ page }) => {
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

  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await share(page);
  await page.getByRole('button', { name: '共有ダイアログを閉じる' }).click();

  blockOperations = true;
  await page.getByLabel('家具の色').fill('#abcdef');
  await expect(page.locator('.sharing-summary')).toContainText('再接続中');
  await expect(page.locator('.catalog').getByRole('button', { name: /^デスク/ })).toBeDisabled();
  await expect(page.getByLabel('家具の色')).toBeDisabled();

  blockOperations = false;
  // The client reconnects automatically. Its button may disappear before a click.
  await expect(page.locator('.sharing-summary')).toContainText('変更は同期済み');
  await expect(page.getByLabel('家具の色')).toHaveValue('#abcdef');
  await expect(page.getByLabel('家具の色')).toBeEnabled();
});

test('存在しない部屋を案内し、初期配置を送信せずに個人編集へ戻れる', async ({ page }) => {
  await openLayout(page, `/planner?room=${'z'.repeat(32)}`);
  await expect(page.getByRole('heading', { name: '共有された部屋を開けませんでした' })).toBeVisible();
  await expect(page.getByRole('region', { name: '部屋の3Dプレビュー' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^ダイニングチェア/ })).toBeDisabled();
  await page.getByRole('button', { name: '個人編集に戻る', exact: true }).click();
  await expect(page.getByRole('button', { name: '部屋を共有', exact: true })).toBeEnabled();
  await expect(page.locator('.sharing-summary')).toHaveCount(0);
  await addCatalogItem(page, 'デスク');
  await expect(count(page)).toContainText('5');
});
test('リンクの作成失敗時も配置を保持し、再試行できる', async ({ page }) => {
  await page.routeWebSocket(/\/api/, ws => {
    ws.onMessage(message => {
      try {
        const parsed = JSON.parse(String(message));
        if (parsed.action === 'createRoom') {
          ws.send(JSON.stringify({
            type: 'error',
            requestId: parsed.requestId,
            status: 503,
            error: '共有を開始できませんでした。',
          }));
        }
      } catch {
        // ignore
      }
    });
  });

  await openLayout(page, '/planner');
  await addCatalogItem(page, 'デスク');
  await page.getByRole('button', { name: '部屋を共有', exact: true }).click();
  await page.getByRole('button', { name: '共有リンクを作成', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('共有を開始できませんでした');
  await expect(page.getByRole('button', { name: '共有リンクを作成', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '共有ダイアログを閉じる' }).click();
  await expect(count(page)).toContainText('5');
  expect(new URL(page.url()).searchParams.has('room')).toBe(false);
});