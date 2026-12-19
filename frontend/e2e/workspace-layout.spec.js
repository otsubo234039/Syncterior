import { test, expect } from './fixtures/test.js';
import { openLayout } from './fixtures/workspace.js';

test('図面画面はスクロールせずヘッダーのブランドとアカウント操作を表示する', async ({ page }) => {
  await page.goto('/planner');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  await expect.poll(() => page.getByRole('banner').evaluate(node => node.getBoundingClientRect().top)).toBe(0);
  await expect(page.getByRole('banner').getByRole('link', { name: 'ランディングページへ移動' })).toBeInViewport();
  await expect(page.getByRole('banner').getByRole('link', { name: 'ログイン', exact: true })).toBeInViewport();
});

test('左サイドバーをスクロールしても3D画面とページの位置を維持する', async ({ page }, testInfo) => {
  await openLayout(page);
  const preview = page.getByRole('region', { name: '部屋の3Dプレビュー' });
  const before = await preview.boundingBox();
  const sidebar = page.locator('.sidebar');
  const scrollContainer = testInfo.project.name === 'mobile' ? sidebar : sidebar.locator('.sidebar-content');
  await scrollContainer.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect.poll(() => scrollContainer.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  await expect.poll(() => preview.boundingBox()).toEqual(before);
  await expect.poll(() => page.evaluate(() => ({
    x: window.scrollX, y: window.scrollY,
    overflow: document.documentElement.scrollHeight > innerHeight
  }))).toEqual({ x: 0, y: 0, overflow: false });
  await expect(preview).toBeInViewport({ ratio: 1 });
  await expect(sidebar.getByRole('button', { name: '保存した個人配置を消去' })).toBeAttached();
});

test('PC版でサイドバーと家具編集欄を個別に開閉できる', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', '開閉ボタンはPC版の左右パネルに表示する');
  await openLayout(page);

  const sidebar = page.locator('.layout-workspace>.sidebar');
  const inspector = page.getByRole('complementary', { name: '家具の編集' });
  const sidebarBounds = await sidebar.boundingBox();
  const inspectorBounds = await inspector.boundingBox();
  const sidebarWidth = sidebarBounds.width;
  const inspectorWidth = inspectorBounds.width;
  const sidebarToggle = page.getByRole('button', { name: 'サイドバーを閉じる' });
  const inspectorToggle = page.getByRole('button', { name: '家具の編集を閉じる' });
  const sidebarToggleBounds = await sidebarToggle.boundingBox();
  const inspectorToggleBounds = await inspectorToggle.boundingBox();
  expect(sidebarToggleBounds.y + sidebarToggleBounds.height / 2).toBeCloseTo(sidebarBounds.y + sidebarBounds.height / 2, 1);
  expect(Math.abs(sidebarToggleBounds.x + sidebarToggleBounds.width / 2 - sidebarBounds.x - sidebarBounds.width)).toBeLessThanOrEqual(1);
  expect(inspectorToggleBounds.y + inspectorToggleBounds.height / 2).toBeCloseTo(inspectorBounds.y + inspectorBounds.height / 2, 1);
  expect(Math.abs(inspectorToggleBounds.x + inspectorToggleBounds.width / 2 - inspectorBounds.x)).toBeLessThanOrEqual(1);

  await sidebarToggle.click();
  await expect(page.getByRole('button', { name: 'サイドバーを開く' })).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar.locator('.sidebar-content')).toHaveCSS('visibility', 'hidden');
  expect((await sidebar.boundingBox()).width).toBeLessThan(sidebarWidth);
  expect((await inspector.boundingBox()).width).toBeCloseTo(inspectorWidth);

  await page.getByRole('button', { name: 'サイドバーを開く' }).click();
  await inspectorToggle.click();
  await expect(page.getByRole('button', { name: '家具の編集を開く' })).toHaveAttribute('aria-expanded', 'false');
  await expect(inspector.locator('.furniture-inspector-content')).toHaveCSS('visibility', 'hidden');
  expect((await inspector.boundingBox()).width).toBeLessThan(inspectorWidth);
  expect((await sidebar.boundingBox()).width).toBeCloseTo(sidebarWidth);

  await page.getByRole('button', { name: '家具の編集を開く' }).click();
  await expect(inspector.locator('.furniture-inspector-content')).toHaveCSS('visibility', 'visible');
  const preview = page.getByRole('region', { name: '部屋の3Dプレビュー' });
  const originalPreview = await preview.boundingBox();
  await page.getByRole('button', { name: 'サイドバーを閉じる' }).click();
  await page.getByRole('button', { name: '家具の編集を閉じる' }).click();
  await expect(sidebar.locator('.sidebar-content')).toHaveCSS('visibility', 'hidden');
  await expect(inspector.locator('.furniture-inspector-content')).toHaveCSS('visibility', 'hidden');
  await expect.poll(async () => (await preview.boundingBox()).width).toBeGreaterThan(originalPreview.width);
  await page.getByRole('button', { name: 'サイドバーを開く' }).click();
  await page.getByRole('button', { name: '家具の編集を開く' }).click();
  await expect.poll(async () => (await preview.boundingBox()).width).toBeCloseTo(originalPreview.width);
});

test('保存・読み込み操作は家具カタログと分離した上部ツールバーに表示する', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'PC版の上部ツールバーはモバイル版と構成が異なる');
  await openLayout(page);
  await expect(page.locator('.room-metrics')).toHaveCount(0);
  const save = page.getByRole('button', { name: '名前を付けて配置を保存', exact: true });
  const load = page.getByRole('button', { name: '保存した配置を読み込む', exact: true });
  const sidebar = page.locator('.sidebar');
  await expect(save).toBeInViewport();
  await expect(load).toBeInViewport();
  const toolbar = await save.locator('xpath=ancestor::div[contains(@class,"workspace-top-actions")]').boundingBox();
  const sidebarBox = await sidebar.boundingBox();
  expect(toolbar.x).toBeGreaterThan(sidebarBox.x + sidebarBox.width);
});

test('家具の編集欄を右側またはモバイルの下側に表示してサイズを変更する', async ({ page }, testInfo) => {
  await openLayout(page);
  await page.getByRole('button', { name: '平面図', exact: true }).click();
  await page.locator('.plan-furniture').first().click();
  const inspector = page.getByRole('complementary', { name: '家具の編集' });
  await expect(inspector.getByRole('group', { name: '家具のプロパティ' })).toBeVisible();
  const preview = await page.getByRole('region', { name: '部屋の平面プレビュー' }).boundingBox();
  const panel = await inspector.boundingBox();
  if (testInfo.project.name === 'mobile') expect(panel.y).toBeGreaterThanOrEqual(preview.y + preview.height);
  else expect(panel.x).toBeGreaterThanOrEqual(preview.x + preview.width);
  const width = inspector.getByRole('spinbutton', { name: '家具の幅 (W)', exact: true });
  await width.fill('0.30');
  await width.blur();
  await expect(width).toHaveValue('0.30');
  await expect(inspector.getByRole('button', { name: '90° 回転' })).toBeVisible();
  await expect(page.getByRole('region', { name: '部屋の平面プレビュー' })).toBeInViewport({ ratio: 1 });
});

test('ヘッダーにアカウント操作、モード切替の右側に共有操作を表示する', async ({ page }) => {
  await openLayout(page);
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('link', { name: 'ログイン', exact: true })).toBeInViewport();
  await expect(banner.getByRole('button', { name: 'ログアウト', exact: true })).toHaveCount(0);
  const modes = page.getByRole('navigation', { name: '作業モード' });
  await expect(modes.getByRole('button', { name: '部屋を共有', exact: true })).toBeInViewport();
  await banner.getByRole('link', { name: 'ログイン', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

for (const mode of ['未対応', '拒否']) {
  test(`全画面APIが${mode}でも画面内で拡大し、終了ボタンとEscで戻れる`, async ({ page }) => {
    await page.addInitScript(mode => {
      Object.defineProperty(Element.prototype, 'requestFullscreen', {
        configurable: true,
        value: mode === '未対応' ? undefined : () => Promise.reject(new Error('denied'))
      });
    }, mode);
    await openLayout(page);
    const preview = page.getByRole('region', { name: '部屋の3Dプレビュー' });
    const before = await preview.boundingBox();
    await page.getByRole('button', { name: '全画面表示', exact: true }).click();
    await expect.poll(() => preview.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
    await page.getByRole('button', { name: '全画面を終了', exact: true }).click();
    await expect.poll(() => preview.boundingBox()).toEqual(before);
    await page.getByRole('button', { name: '全画面表示', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => preview.boundingBox()).toEqual(before);
    await expect(page.getByRole('button', { name: '全画面表示', exact: true })).toHaveAttribute('aria-pressed', 'false');
  });
}

test('ブラウザの全画面表示から終了して配置画面へ戻れる', async ({ page }) => {
  await openLayout(page);
  const preview = page.getByRole('region', { name: '部屋の3Dプレビュー' });
  const before = await preview.boundingBox();
  await page.getByRole('button', { name: '全画面表示', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains('canvas-wrap'))).toBe(true);
  await page.getByRole('button', { name: '全画面を終了', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect.poll(() => preview.boundingBox()).toEqual(before);
});


test('全画面要求の応答前に図面へ戻っても遅延した拒否を適用しない', async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => new Promise((_, reject) => { window.rejectFullscreen = reject; });
  });
  await openLayout(page);
  await page.getByRole('button', { name: '全画面表示', exact: true }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await page.evaluate(() => window.rejectFullscreen(new Error('delayed rejection')));
  await expect(page.getByRole('region', { name: '図面の編集', exact: true })).toBeVisible();
  await expect(page.locator('.canvas-expanded')).toHaveCount(0);
  await page.getByRole('button', { name: '3D・家具配置', exact: true }).click();
  await expect(page.getByRole('button', { name: '全画面表示', exact: true })).toHaveAttribute('aria-pressed', 'false');
});
