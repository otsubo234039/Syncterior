import { expect } from './test.js';
import { acceptChange } from './workspace.js';

export async function observeImageAnalysis(page) {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.imageAnalyses = [];
    window.imageAnalysisInputs = [];
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        this.floorAnalysis = String(url).includes('opencv-worker-');
        if (String(url).includes('opencv-worker-')) this.addEventListener('message', ({ data }) => {
          if (data.engine) window.imageAnalyses.push(data);
        });
      }
      postMessage(data, ...options) {
        if (this.floorAnalysis) {
          const pixels = new Uint8ClampedArray(data.pixels), mask = data.backgroundMask && new Uint8Array(data.backgroundMask);
          let colored = 0, hiddenColor = 0;
          for (let i = 0; i < pixels.length; i += 4) if (pixels[i+3] >= 128
            && Math.max(pixels[i],pixels[i+1],pixels[i+2])-Math.min(pixels[i],pixels[i+1],pixels[i+2]) > 45) {
            colored++; if (mask?.[i/4]) hiddenColor++;
          }
          window.imageAnalysisInputs.push({ width: data.width,height: data.height,colored,hiddenColor,
            background: mask?.reduce((sum,value) => sum+value,0) });
        }
        return super.postMessage(data,...options);
      }
    };
  });
}

export async function dragImageCrop(page, a, b, touch = false, cancel = false) {
  const svg = page.getByRole('group', { name: '解析範囲の選択図', exact: true });
  await svg.scrollIntoViewIfNeeded();
  const positions = await svg.evaluate((node, points) => points.map(([x,y]) => {
    const box = node.viewBox.baseVal;
    const at = new DOMPoint(x * box.width, y * box.height).matrixTransform(node.getScreenCTM());
    return { x: at.x, y: at.y };
  }), [a,b]);
  if (touch) {
    const client = await page.context().newCDPSession(page);
    try {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [positions[0]] });
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [positions[1]] });
      await client.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
    } finally { await client.detach(); }
  } else {
    await page.mouse.move(positions[0].x, positions[0].y); await page.mouse.down();
    await page.mouse.move(positions[1].x, positions[1].y, { steps: 4 });
    if (cancel) await svg.dispatchEvent('pointercancel', { pointerId: 1,pointerType: 'mouse' });
    await page.mouse.up();
  }
}

export async function analyzeSelectedImage(page) {
  await page.getByRole('button', { name: '選択範囲を解析', exact: true }).click();
  const ready = page.getByRole('status').filter({ hasText: '解析できました。サイズを合わせてください。' });
  const confirmation = page.locator('.change-confirmation');
  await expect(confirmation.or(ready).first()).toBeVisible();
  if (await confirmation.isVisible()) await acceptChange(page, '画像を切り替える');
  await expect(ready).toBeVisible();
}

export async function syntheticCropImage(page) {
  return Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 2000; canvas.height = 1000;
    const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0,0,2000,1000);
    context.strokeStyle = '#000'; context.lineWidth = 10; context.strokeRect(220,120,580,620); context.strokeRect(1400,100,400,700);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
}
