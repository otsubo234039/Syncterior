// 下絵は解析時のPNGだけを保存する。外部URL・SVG・画素配列・解析用マスクは保存しない。
export const MAX_DRAWING_DOCUMENT_LENGTH = 7_000_000;
const PREFIX = 'data:image/png;base64,';

function pngSize(preview) {
  if (typeof preview !== 'string' || preview.length > 6_000_000 || !preview.startsWith(PREFIX)) return null;
  const base64 = preview.slice(PREFIX.length);
  if (!base64.length || base64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  const header = atob(base64.slice(0, 32));
  const byte = index => header.charCodeAt(index);
  if (header.length < 24 || [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82].some((value, index) => byte(index) !== value)) return null;
  const uint32 = index => byte(index) * 16777216 + byte(index + 1) * 65536 + byte(index + 2) * 256 + byte(index + 3);
  const width = uint32(16), height = uint32(20);
  return width >= 1 && height >= 1 && width <= 1024 && height <= 1024 ? { width, height } : null;
}

export function isDrawingImage(image) {
  if (!image || Object.keys(image).some(key => !['preview', 'width', 'height'].includes(key))) return false;
  const size = pngSize(image.preview);
  return Boolean(size && image.width === size.width && image.height === size.height);
}

export function drawingImageDocument(image) {
  if (!image) return undefined;
  const size = pngSize(image.preview);
  if (!size) throw new Error('保存する下絵が正しくありません。');
  return { preview: image.preview, ...size };
}

export async function restoreDrawingImage(image, { signal } = {}) {
  signal?.throwIfAborted();
  if (!isDrawingImage(image)) throw new Error('保存した下絵が正しくありません。');
  const bytes = Uint8Array.from(atob(image.preview.slice(PREFIX.length)), char => char.charCodeAt(0));
  let bitmap;
  try { bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); }
  catch { throw new Error('保存した下絵を読み込めません。画像が壊れていないか確認してください。'); }
  try {
    signal?.throwIfAborted();
    if (bitmap.width !== image.width || bitmap.height !== image.height) throw new Error('保存した下絵の寸法が正しくありません。');
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return { ...image, pixels: context.getImageData(0, 0, bitmap.width, bitmap.height),
      sourceWidth: bitmap.width, sourceHeight: bitmap.height };
  } finally { bitmap.close(); }
}
