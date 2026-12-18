import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/test.js';
import { openImageImport } from './fixtures/workspace.js';
import { analyzeSelectedImage, dragImageCrop, observeImageAnalysis } from './fixtures/image-crop.js';
import { floorPlanFromLines } from '../src/features/room-planner/utils/floor-plan-detection.js';
import { isFloorPlan } from '../src/features/room-planner/utils/floor-plan.js';
import { imageCropBounds } from '../src/features/room-planner/utils/floor-plan-image-crop.js';
import { evaluateLayoutReferences, evaluateWallReferences } from '../src/features/room-planner/utils/floor-plan-evaluation.js';

const references = JSON.parse(readFileSync(new URL('./fixtures/floor-plans/references.json', import.meta.url))).images;
Object.assign(references, JSON.parse(readFileSync(new URL('./fixtures/floor-plans/holdout/references-audited.json', import.meta.url))).images);

function clipLine([x1,y1,x2,y2], [left,top,right,bottom]) {
  let start = 0, end = 1;
  const dx = x2-x1, dy = y2-y1;
  for (const [p,q] of [[-dx,x1-left], [dx,right-x1], [-dy,y1-top], [dy,bottom-y1]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const at = q/p;
    if (p < 0) start = Math.max(start,at); else end = Math.min(end,at);
    if (start >= end) return null;
  }
  return [x1+dx*start,y1+dy*start,x1+dx*end,y1+dy*end];
}

for (const name of ['monochrome','colored','dark-background','textured','cottage','riverside']) {
  test(`実画像 ${name} の全体指定は既定の解析と一致し、範囲を狭めた品質を共通の部分注釈で比較する`, { tag: ['@quality', '@quality-only'] }, async ({ page }, testInfo) => {
    await observeImageAnalysis(page); await page.goto('/planner'); await openImageImport(page);
    const file = ['cottage','riverside'].includes(name) ? `holdout/${name}.png` : `${name}.jpg`;
    await page.getByLabel('間取り画像', { exact: true }).setInputFiles(fileURLToPath(new URL(`./fixtures/floor-plans/${file}`, import.meta.url)));
    await expect(page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' })).toBeVisible();
    const legacyPreview = await page.evaluate(async encoded => {
      const bytes = Uint8Array.from(atob(encoded),value => value.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      try {
        const ratio = Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
        const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width*ratio); canvas.height = Math.round(bitmap.height*ratio);
        canvas.getContext('2d',{ willReadFrequently: true }).drawImage(bitmap,0,0,canvas.width,canvas.height);
        return canvas.toDataURL('image/png');
      } finally { bitmap.close(); }
    },readFileSync(new URL(`./fixtures/floor-plans/${file}`,import.meta.url)).toString('base64'));
    expect(await page.locator('.floor-drawing image').evaluate((node,expected) => node.getAttribute('href') === expected,legacyPreview),
      '既定の全体取り込みの画素は従来の縮小描画と一致する').toBe(true);
    const baseline = await page.evaluate(() => window.imageAnalyses[0]);
    await page.getByRole('button', { name: '解析範囲を変更', exact: true }).click();
    const text = await page.getByRole('status').filter({ hasText: '選択範囲：' }).textContent();
    const [,sourceWidth,sourceHeight] = text.match(/選択範囲：(\d+) × (\d+) px/).map(Number);
    await analyzeSelectedImage(page);
    const full = await page.evaluate(() => window.imageAnalyses[1]);
    expect(full).toEqual(baseline);
    await page.getByRole('button', { name: '解析範囲を変更', exact: true }).click();
    await dragImageCrop(page, [.125,.125], [.875,.875]);
    const crop = await page.getByRole('group', { name: '解析範囲の選択図', exact: true }).evaluate(svg => {
      const rect = svg.querySelector('.image-crop-selection'), box = svg.viewBox.baseVal;
      return { x: Number(rect.getAttribute('x'))/box.width, y: Number(rect.getAttribute('y'))/box.height,
        width: Number(rect.getAttribute('width'))/box.width, height: Number(rect.getAttribute('height'))/box.height };
    });
    const bounds = imageCropBounds(sourceWidth,sourceHeight,crop);
    await analyzeSelectedImage(page);
    const cropped = await page.evaluate(() => window.imageAnalyses[2]);
    const fullPlan = floorPlanFromLines(full), croppedPlan = floorPlanFromLines(cropped);
    expect(isFloorPlan(croppedPlan)).toBe(true);
    const reference = references[name];
    const offset = [bounds.x/sourceWidth*reference.width, bounds.y/sourceHeight*reference.height];
    const size = [bounds.width/sourceWidth*reference.width, bounds.height/sourceHeight*reference.height];
    // 切断した境界8pxを除き、両方で見えている同じ壁・非壁領域だけを比較する。
    const interior = [offset[0]+8,offset[1]+8,offset[0]+size[0]-8,offset[1]+size[1]-8];
    const inside = ([x,y]) => x >= interior[0] && x <= interior[2] && y >= interior[1] && y <= interior[3];
    const common = { ...reference, walls: reference.walls.map(line => clipLine(line,interior)).filter(Boolean),
      nonWalls: reference.nonWalls.map(region => ({ ...region, box: [Math.max(region.box[0],interior[0]),Math.max(region.box[1],interior[1]),
        Math.min(region.box[2],interior[2]),Math.min(region.box[3],interior[3])] })).filter(({box:[l,t,r,b]}) => l < r && t < b) };
    for (const key of ['openings','solidPoints','freePoints']) common[key] = (reference[key] ?? []).map(group => ({ ...group, points: group.points.filter(inside) }));
    const lines = (plan, origin, extent) => plan.walls.map(wall => [...wall.start,...wall.end]
      .map((value, i) => origin[i%2] + value / (i%2 ? plan.d : plan.w) * extent[i%2]));
    const cropReference = { ...common, width: cropped.width, height: cropped.height };
    for (const key of ['openings','solidPoints','freePoints']) cropReference[key] = common[key].map(group => ({ ...group,
      points: group.points.map(point => point.map((value, axis) => (value-offset[axis])/size[axis]*(axis ? cropped.height : cropped.width))) }));
    const metrics = { image: name, source: [sourceWidth,sourceHeight], crop: bounds, fullSelectionMatches: true, comparedWalls: common.walls.length,
      colorFallback: { baseline: full.usedColorFallback, cropped: cropped.usedColorFallback },
      lines: { baseline: full.lines.length/4, cropped: cropped.lines.length/4 },
      inputs: await page.evaluate(() => window.imageAnalysisInputs),
      baseline: { ...evaluateWallReferences(lines(fullPlan,[0,0],[reference.width,reference.height]),common,4), ...evaluateLayoutReferences(fullPlan,common) },
      cropped: { ...evaluateWallReferences(lines(croppedPlan,offset,size),common,4), ...evaluateLayoutReferences(croppedPlan,cropReference) } };
    await testInfo.attach('範囲指定の部分評価', { body: JSON.stringify(metrics,null,2), contentType: 'application/json' });
    await testInfo.attach('範囲指定の壁候補データ', { body: JSON.stringify({ full,cropped }), contentType: 'application/json' });
    console.log(`範囲指定の部分評価 ${testInfo.project.name}: ${JSON.stringify(metrics)}`);
  });
}
