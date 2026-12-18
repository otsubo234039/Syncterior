import { MAX_TEXTURES, MAX_TEXTURE_BYTES } from './surface-texture.js';
export const TEXTURE_DATABASE = 'syncterior.surface-textures';
const memory = new Map();

function access(id, blob) {
  return new Promise((resolve, reject) => {
    let database, transaction, settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(timer); database?.close();
      if (error) reject(error); else resolve(value);
    };
    const timer = setTimeout(() => {
      try { transaction?.abort(); } catch { /* 終了済み */ }
      finish(new Error('素材の保存領域に接続できませんでした。'));
    }, 5000);
    try {
      const open = globalThis.indexedDB.open(TEXTURE_DATABASE, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('textures');
      open.onerror = () => finish(open.error); open.onblocked = () => finish(new Error('素材の保存領域を開けませんでした。'));
      open.onsuccess = () => {
        database = open.result;
        if (settled) { database.close(); return; }
        try {
          transaction = database.transaction('textures', blob ? 'readwrite' : 'readonly');
          const store = transaction.objectStore('textures'), request = blob ? store.put(blob, id) : store.get(id);
          transaction.oncomplete = () => finish(null, request.result);
          transaction.onabort = () => finish(transaction.error ?? new Error('素材を保存できませんでした。'));
          transaction.onerror = () => finish(transaction.error ?? new Error('素材を保存できませんでした。'));
        } catch (error) { finish(error); }
      };
    } catch (error) { finish(error); }
  });
}

export async function saveSurfaceTexture(blob, textures) {
  if (!(blob instanceof Blob) || blob.type !== 'image/png' || !blob.size || blob.size > MAX_TEXTURE_BYTES) throw new Error('素材の画像が正しくありません。');
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const assetId = [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('');
  if (textures && !Object.hasOwn(textures, `texture-${assetId}`) && Object.keys(textures).length >= MAX_TEXTURES) throw new Error('取り込める素材は20件までです。');
  memory.set(assetId, blob);
  try { await access(assetId, blob); memory.delete(assetId); return { assetId, error: '' }; }
  catch { return { assetId, error: '素材を保存できませんでした。この画面では使えますが、再読み込み後は再取り込みが必要です。' }; }
}

export async function loadSurfaceTexture(assetId) {
  if (!/^[a-f0-9]{64}$/.test(assetId)) throw new Error('素材の参照が正しくありません。');
  const blob = memory.get(assetId) ?? await access(assetId);
  if (!(blob instanceof Blob) || blob.type !== 'image/png' || !blob.size || blob.size > MAX_TEXTURE_BYTES) throw new Error('保存した素材が見つかりません。画像を再度取り込んでください。');
  return blob;
}
