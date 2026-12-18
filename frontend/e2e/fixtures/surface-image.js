export async function textureImage(page, name = '持込素材.png') {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 64;
    const context = canvas.getContext('2d');
    context.fillStyle = '#244dc7'; context.fillRect(0, 0, 128, 64);
    context.fillStyle = '#ffdf35'; context.fillRect(0, 0, 64, 32); context.fillRect(64, 32, 64, 32);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

export async function storedTextureCount(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('syncterior.surface-textures', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, transaction = db.transaction('textures'), count = transaction.objectStore('textures').count();
      transaction.oncomplete = () => { db.close(); resolve(count.result); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    };
  }));
}

export async function observeTextureUploads(page) {
  await page.addInitScript(() => {
    window.textureUploads = [];
    const getContext = HTMLCanvasElement.prototype.getContext, seen = new WeakSet();
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const context = getContext.apply(this, args);
      if (context && /webgl/.test(args[0]) && !seen.has(context)) {
        seen.add(context);
        // WebGL 2ではtexStorage2Dで確保した領域へtexSubImage2Dで画像を転送する。
        for (const name of ['texImage2D', 'texSubImage2D']) {
          const upload = context[name].bind(context);
          context[name] = (...values) => {
            const image = values.at(-1);
            if (image instanceof HTMLImageElement && image.src.startsWith('blob:')) window.textureUploads.push([image.width, image.height]);
            return upload(...values);
          };
        }
      }
      return context;
    };
  });
}
