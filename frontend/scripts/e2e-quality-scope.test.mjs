import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requiresQuality } from './e2e-quality-scope.mjs';

test('通常の資料・家具描画・スタイル変更だけなら全画像の品質評価を要求しない', () => {
  for (const event of ['pull_request', 'push']) {
    assert.equal(requiresQuality(event, ['README.md', 'frontend/docs/drawing-mode.md',
      'frontend/src/app/styles.css', 'frontend/src/features/room-planner/components/furniture.jsx']), false);
    assert.equal(requiresQuality(event, []), false);
  }
});

test('画像認識・OCR・図面形状とテスト基盤の変更は品質評価を要求する', () => {
  for (const path of ['frontend/src/features/room-planner/utils/opencv-worker.js',
    'frontend/src/features/room-planner/utils/floor-plan-calibration.js',
    'frontend/src/features/room-planner/utils/room-name-index.js',
    'frontend/src/features/room-planner/utils/paddle-room-words.js',
    'frontend/src/features/room-planner/hooks/use-room-planner.js',
    'frontend/src/features/room-planner/components/drawing-room-registration.jsx',
    'frontend/src/features/room-planner/data/plans.js',
    'frontend/e2e/room-name-crop.spec.js', 'frontend/e2e/fixtures/floor-plans/colored.jpg',
    'frontend/public/vendor/opencv.js', 'frontend/package-lock.json',
    'frontend/playwright.config.js', 'frontend/vite.config.js',
    'frontend/scripts/run-e2e.js', 'frontend/scripts/e2e-quality-scope.mjs',
    '.github/workflows/frontend-ci.yml']) {
    assert.equal(requiresQuality('pull_request', ['README.md', path]), true, path);
  }
});

test('定期・手動・未知のイベントや差分取得失敗では品質評価を省略しない', () => {
  for (const event of ['schedule', 'workflow_dispatch', undefined, 'unknown']) {
    assert.equal(requiresQuality(event, []), true);
  }
  for (const paths of [undefined, null, {}, [null]]) assert.equal(requiresQuality('pull_request', paths), true);
});
