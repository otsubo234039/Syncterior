import { test, expect } from './fixtures/test.js';
import { editablePlan, seedEditablePlan, savedPlan, pickEditPoint } from './fixtures/plan-edit.js';
import { acceptChange, openDrawingTools, enterLayout, reloadPlanner } from './fixtures/workspace.js';

const upload = (page, plan, drawingId) => page.getByLabel('図面ファイルを開く', { exact: true }).setInputFiles({
  name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, plan, drawingId })),
});

// desktop / mobileの両方で、3Dモジュールを開かず個人配置へ反映されることを確認する。
test('図面の読み込み時に家具の置換を確認し、3D表示を押す前に配置へ反映する', async ({ page }) => {
  await seedEditablePlan(page, [{ id: 'desk', type: 'desk', name: 'デスク', w: 1, d: .5, h: .7, x: 0, z: 0, rot: 0, color: '#123456' }]);
  await page.goto('/planner'); const before = await savedPlan(page);
  const next = { ...editablePlan, name: '新しい間取り', walls: [] };
  await openDrawingTools(page); await upload(page, next, 'next-drawing');
  await expect(page.locator('.change-confirmation')).toContainText('現在の家具配置はリセット');
  expect(await savedPlan(page)).toEqual(before);
  await page.keyboard.press('Escape'); expect(await savedPlan(page)).toEqual(before);
  await upload(page, next, 'next-drawing'); await acceptChange(page, '図面を置き換える');
  await expect.poll(async () => (await savedPlan(page)).room.customPlan).toEqual(next);
  expect((await savedPlan(page)).room.items).toEqual([]);
  await expect(page.locator('canvas')).toHaveCount(0);
  await enterLayout(page); await expect(page.getByRole('heading', { name: next.name, exact: true })).toBeVisible();
  await expect(page.locator('.change-confirmation')).toHaveCount(0);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText(editablePlan.name);
  expect((await savedPlan(page)).room.items).toEqual(before.room.items);
});

test('確定した壁の編集とUndo・Redoを3D配置へ同期し、保存図面より現在の配置を優先して復元する', async ({ page }) => {
  await seedEditablePlan(page); await page.goto('/planner');
  await page.getByRole('button', { name: '図面を保存', exact: true }).click();
  await page.getByRole('button', { name: '壁を追加', exact: true }).click();
  await pickEditPoint(page, [2, 2]); await pickEditPoint(page, [5, 2]);
  await expect.poll(async () => (await savedPlan(page)).room.customPlan.walls.length).toBe(2);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect.poll(async () => (await savedPlan(page)).room.customPlan.walls.length).toBe(1);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await expect.poll(async () => (await savedPlan(page)).room.customPlan.walls.length).toBe(2);
  await reloadPlanner(page);
  await expect(page.getByRole('button', { name: /^壁\d+を選択$/ })).toHaveCount(2);
});

test('3Dでプリセットを変更すると図面の寸法・名前も変わり、表示切替だけでは家具を初期化しない', async ({ page }) => {
  await seedEditablePlan(page); await page.goto('/planner'); await enterLayout(page);
  await page.getByRole('combobox', { name: '間取り', exact: true }).selectOption('family');
  await acceptChange(page, '初期化して変更');
  const before = await savedPlan(page);
  await page.getByRole('button', { name: '図面モード', exact: true }).click();
  await expect(page.locator('.drawing-metadata-panel > summary')).toContainText('ファミリー');
  await expect(page.locator('.drawing-metadata-panel .drawing-metadata')).toContainText('8.4 m × 6.6 m');
  await enterLayout(page); expect(await savedPlan(page)).toEqual(before);
});

test('部屋の登録Undo後に再検出でき、登録済みの部屋を一覧から改名して即時同期する', async ({ page }) => {
  const corners = [[.5,.5],[7.5,.5],[7.5,5.5],[.5,5.5]];
  const plan = { ...editablePlan, walls: corners.map((start, i) => ({ id: `outer-${i}`, start, end: corners[(i+1)%4], openings: [] })) };
  await page.addInitScript(plan => localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan })), plan);
  await page.goto('/planner'); await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  const candidate = page.getByRole('button', { name: '部屋候補1を選択', exact: true });
  await candidate.click(); await page.getByLabel('部屋名', { exact: true }).fill('居間');
  await page.getByRole('button', { name: 'この部屋を登録', exact: true }).click();
  await expect(candidate).toHaveCount(0);
  await page.getByRole('button', { name: '元に戻す', exact: true }).click(); await expect(candidate).toBeVisible();
  await page.getByRole('button', { name: '候補を再検出', exact: true }).click(); await expect(candidate).toBeVisible();
  await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  const room = (await savedPlan(page)).room.customPlan.annotations.rooms[0];
  const registeredRoom = page.getByRole('combobox', { name: '登録した部屋', exact: true });
  await expect(registeredRoom).toBeVisible();
  const selectionBox = await registeredRoom.boundingBox();
  const panelBox = await registeredRoom.locator('..').boundingBox();
  expect(selectionBox.height).toBeGreaterThanOrEqual(40);
  expect(selectionBox.x).toBeGreaterThanOrEqual(panelBox.x);
  expect(selectionBox.x + selectionBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);
  await registeredRoom.selectOption(room.id);
  await page.getByLabel('選択した部屋名', { exact: true }).fill('寝室');
  await page.getByRole('button', { name: '部屋名を更新', exact: true }).click();
  await expect.poll(async () => (await savedPlan(page)).room.customPlan.annotations.rooms[0].name).toBe('寝室');
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  await expect.poll(async () => (await savedPlan(page)).room.customPlan.annotations.rooms[0].name).toBe('居間');
});


test('図形が変わらない名前編集とUndoで進行中の部屋候補解析を止めない', async ({ page }) => {
  const corners = [[.5,.5],[7.5,.5],[7.5,5.5],[.5,5.5]];
  const plan = { ...editablePlan, walls: corners.map((start, i) => ({ id: `outer-${i}`, start, end: corners[(i+1)%4], openings: [] })) };
  await page.addInitScript(plan => {
    localStorage.setItem('syncterior.drawing', JSON.stringify({ version: 1, plan }));
    const NativeWorker = window.Worker;
    window.drawingRoomJobs = [];
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        if (String(url).includes('drawing-room-worker-')) {
          const job = { stopped: false, worker: this }; window.drawingRoomJobs.push(job);
          const terminate = this.terminate.bind(this);
          this.terminate = () => { job.stopped = true; terminate(); };
          const postMessage = this.postMessage.bind(this);
          this.postMessage = data => { job.release = () => postMessage(data); };
        }
      }
    };
  }, plan);
  await page.goto('/planner'); await page.getByRole('button', { name: '部屋を登録', exact: true }).click();
  await expect(page.getByRole('combobox', { name: '部屋候補', exact: true })).toHaveAttribute('aria-busy', 'true');
  await page.locator('.drawing-metadata-panel > summary').click();
  await page.locator('.drawing-metadata-panel').getByLabel('図面名', { exact: true }).fill('候補解析中に改名');
  await page.getByRole('button', { name: '図面情報を更新', exact: true }).click();
  await page.getByRole('button', { name: '元に戻す', exact: true }).click();
  expect(await page.evaluate(() => window.drawingRoomJobs.map(job => job.stopped))).toEqual([false]);
  await page.evaluate(() => window.drawingRoomJobs[0].release());
  await expect(page.getByRole('button', { name: '部屋候補1を選択', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: '部屋候補', exact: true })).toHaveAttribute('aria-busy', 'false');
});
