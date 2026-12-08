import { extractRoomWords, roomOcrRegion, pointInRoom } from '../../src/features/room-planner/utils/room-name-candidates.js';
import { ocrBorderInk } from './tesseract-image.js';

// 固定版Tesseract.jsのWorkerプロトコルを使い、初期化中も直ちに終了できるよう
// ネイティブWorkerを所有する。全素材は同じ配信元から取得し、画像を送信しない。
export function recognizeRoomNamesJob(image, signal, { workerUrl, coreUrl, japaneseUrl, points, timeout = 90_000 }) {
  return new Promise((resolve, reject) => {
    let worker, pending, timer, bitmap, settled = false, sequence = 0;
    const download = new AbortController();
    const finish = (error, words) => {
      if (settled) return;
      settled = true; clearTimeout(timer); download.abort(); worker?.terminate(); bitmap?.close();
      signal?.removeEventListener('abort', abort);
      pending?.reject(error ?? new DOMException('終了しました。', 'AbortError')); pending = null;
      if (error) reject(error); else resolve(words);
    };
    const abort = () => finish(new DOMException('文字認識を中止しました。', 'AbortError'));
    const send = (action, payload) => new Promise((resolve, reject) => {
      if (settled) { reject(new DOMException('文字認識を中止しました。', 'AbortError')); return; }
      const jobId = `room-ocr-${++sequence}`; pending = { jobId, resolve, reject };
      worker.postMessage({ workerId: 'room-ocr', jobId, action, payload });
    });
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) { abort(); return; }
    timer = setTimeout(() => finish(new Error('文字認識が時間内に完了しませんでした。手入力で続けられます。')), timeout);
    void (async () => {
      try {
        worker = new Worker(new URL(workerUrl, location.href));
        worker.onerror = () => finish(new Error('文字認識を起動できませんでした。手入力で続けられます。'));
        worker.onmessage = ({ data }) => {
          if (settled || data.jobId !== pending?.jobId || data.status === 'progress') return;
          const job = pending; pending = null;
          if (data.status === 'resolve') job.resolve(data.data);
          else job.reject(new Error('文字認識に失敗しました。手入力で続けられます。'));
        };
        await send('load', { options: { lstmOnly: true, corePath: new URL(coreUrl, location.href).href } });
        const response = await fetch(japaneseUrl, { signal: download.signal });
        if (!response.ok) throw new Error('文字認識の辞書を読み込めませんでした。');
        await send('loadLanguage', { langs: [{ code: 'jpn', data: new Uint8Array(await response.arrayBuffer()) }], options: { cacheMethod: 'none' } });
        await send('initialize', { langs: 'jpn', oem: 1, config: {} });
        await send('setParameters', { params: { tessedit_pageseg_mode: '11' } });
        const region = roomOcrRegion(points, image.pixels.width, image.pixels.height);
        const loaded = await createImageBitmap(image.pixels, region.x, region.y, region.width, region.height);
        if (settled) { loaded.close(); return; }
        bitmap = loaded;
        const words = [];
        const outline = Array.isArray(points) && points.length >= 3 && points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) ? points : null;
        for (const rotation of [0, 270, 90, 180]) {
          const canvas = document.createElement('canvas');
          const render = async (magnification, clean = false) => {
            const scale = Math.min(magnification, 2048 / Math.max(bitmap.width,bitmap.height));
            canvas.width = Math.round((rotation % 180 ? bitmap.height : bitmap.width) * scale);
            canvas.height = Math.round((rotation % 180 ? bitmap.width : bitmap.height) * scale);
            const context = canvas.getContext('2d', { willReadFrequently: true });
            context.fillStyle = '#fff'; context.fillRect(0,0,canvas.width,canvas.height);
            context.imageSmoothingQuality = 'high';
            context.scale(scale, scale);
            if (rotation === 90) context.translate(bitmap.height,0);
            if (rotation === 180) context.translate(bitmap.width,bitmap.height);
            if (rotation === 270) context.translate(0,bitmap.width);
            context.rotate(rotation * Math.PI / 180);
            context.drawImage(bitmap,0,0);
            if (clean) {
              const pixels = context.getImageData(0,0,canvas.width,canvas.height);
              const border = ocrBorderInk(pixels.data,canvas.width,canvas.height);
              if (border) {
                for (let i = 0; i < border.length; i++) if (border[i]) pixels.data.fill(255,i * 4,i * 4 + 4);
                context.putImageData(pixels,0,0);
              }
            }
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            if (!blob) throw new Error('文字認識用の画像を作れませんでした。');
            return { image: new Uint8Array(await blob.arrayBuffer()), options: {}, output: { blocks: true, text: true } };
          };
          const payload = await render(2);
          const data = await send('recognize', payload);
          let found = extractRoomWords(data.blocks, canvas.width, canvas.height, rotation);
          // 部屋だけを切り出した場合、罫線で疎な文字の分割に失敗しても
          // 一つの文字ブロックとして再試行する。全図を一つの室とは扱わない。
          if (!found.length && (region.width < image.pixels.width || region.height < image.pixels.height)) {
            await send('setParameters', { params: { tessedit_pageseg_mode: '6' } });
            const retry = await send('recognize', await render(2, true));
            found = extractRoomWords(retry.blocks, canvas.width, canvas.height, rotation);
            if (!found.length) {
              const enlarged = await send('recognize', await render(4, true));
              found = extractRoomWords(enlarged.blocks, canvas.width, canvas.height, rotation);
            }
            await send('setParameters', { params: { tessedit_pageseg_mode: '11' } });
          }
          words.push(...found.map(word => ({ ...word,
            center: [(region.x + word.center[0] * region.width) / image.pixels.width, (region.y + word.center[1] * region.height) / image.pixels.height] })));
          canvas.width = canvas.height = 0;
          if (words.some(word => word.confidence >= 60 && (!outline || pointInRoom(word.center,outline)))) break;
        }
        finish(null, words);
      } catch (error) { finish(error?.name === 'AbortError' ? error : new Error('文字認識に失敗しました。手入力で続けられます。')); }
    })();
  });
}
