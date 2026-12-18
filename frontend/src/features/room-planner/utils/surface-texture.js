export const MAX_TEXTURES = 20;
export const MAX_TEXTURE_BYTES = 5 * 1024 * 1024;
export const isTextureId = value => typeof value === 'string' && /^texture-[a-f0-9]{64}$/.test(value);

export function isTextureLibrary(textures) {
  return Boolean(textures && typeof textures === 'object' && !Array.isArray(textures)
    && Object.keys(textures).length <= MAX_TEXTURES
    && Object.entries(textures).every(([id, entry]) => isTextureId(id) && entry && !Array.isArray(entry)
      && Object.keys(entry).every(key => ['name', 'assetId'].includes(key))
      && id === `texture-${entry.assetId}` && typeof entry.name === 'string' && entry.name.trim().length > 0 && entry.name.length <= 80));
}

export async function readSurfaceTexture(file, { signal } = {}) {
  signal?.throwIfAborted();
  if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024 || file.size === 0) {
    throw new Error('JPEG・PNG・WebPの10MB以下の画像を選択してください。');
  }
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('画像を読み込めませんでした。'); }
  try {
    signal?.throwIfAborted();
    if (bitmap.width < 32 || bitmap.height < 32 || bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > 20_000_000) {
      throw new Error('画像は各辺32〜8192px、合計2000万画素以下にしてください。');
    }
    const factor = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * factor)); canvas.height = Math.max(1, Math.round(bitmap.height * factor));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    signal?.throwIfAborted();
    if (!blob || blob.size > MAX_TEXTURE_BYTES) throw new Error('画像を素材として取り込めませんでした。');
    return { blob, name: (file.name?.replace(/\.[^.]+$/, '').trim() || '取り込んだ素材').slice(0, 80) };
  } finally { bitmap.close(); }
}
