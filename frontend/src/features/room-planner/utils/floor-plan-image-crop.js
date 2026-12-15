export const fullImageCrop = { x: 0, y: 0, width: 1, height: 1 };

export function imageAnalysisSize({ width, height }) {
  const ratio = Math.min(1,1024/Math.max(width,height));
  return { width: Math.round(width*ratio),height: Math.round(height*ratio) };
}

export function imageCropFromPoints(a, b) {
  if (![a, b].every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) return null;
  const [left, top] = a.map((value, axis) => Math.max(0, Math.min(1, Math.min(value, b[axis]))));
  const [right, bottom] = a.map((value, axis) => Math.max(0, Math.min(1, Math.max(value, b[axis]))));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// 元画像の画素へ揃えてから縮小する。選択前の縮小画像を再拡大しない。
export function imageCropBounds(width, height, crop = fullImageCrop) {
  if (![width, height].every(value => Number.isSafeInteger(value) && value >= 32 && value <= 8192)
    || width * height > 20_000_000 || !crop
    || ![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite)
    || crop.x < 0 || crop.y < 0 || crop.width <= 0 || crop.height <= 0
    || crop.x + crop.width > 1 + 1e-12 || crop.y + crop.height > 1 + 1e-12) return null;
  const x = Math.floor(crop.x * width + 1e-7), y = Math.floor(crop.y * height + 1e-7);
  const w = Math.min(width, Math.ceil((crop.x + crop.width) * width - 1e-7)) - x;
  const h = Math.min(height, Math.ceil((crop.y + crop.height) * height - 1e-7)) - y;
  return w >= 32 && h >= 32 ? { x, y, width: w, height: h } : null;
}

function hasChromaticInk(data) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i+3] >= 128 && Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2]) > 45) return true;
  }
  return false;
}

export function imageBackgroundUsesContrast({ data }, background) {
  return background.reduce((sum,value) => sum+value,0) >= background.length*.1
    && (!hasChromaticInk(data) || data.every((value,index) => index%4 !== 3 || value === 255));
}

// 全体プレビューで外周背景につながる黒だけを識別する。切断された壁を新しい背景と扱わない。
export function imageBackgroundMask({ width, height, data }) {
  const count = width * height, outside = new Uint8Array(count), queue = new Int32Array(count);
  const chromatic = hasChromaticInk(data);
  const dark = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const at = i*4, alpha = chromatic ? 1 : data[at+3]/255;
    dark[i] = Math.round(Math.max(data[at],data[at+1],data[at+2])*alpha+255*(1-alpha)) < 40 ? 1 : 0;
  }
  let head = 0, tail = 0;
  const add = i => { if (dark[i] && !outside[i]) { outside[i] = 1; queue[tail++] = i; } };
  for (let x = 0; x < width; x++) { add(x); add((height-1)*width+x); }
  for (let y = 0; y < height; y++) { add(y*width); add(y*width+width-1); }
  while (head < tail) {
    const i = queue[head++], x = i%width;
    if (x) add(i-1); if (x+1 < width) add(i+1);
    if (i >= width) add(i-width); if (i+width < count) add(i+width);
  }
  return outside;
}

export function cropImageBackgroundMask(pixels, sourceWidth, sourceHeight, bounds, width, height, original = imageBackgroundMask(pixels)) {
  const cropped = new Uint8Array(width*height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const px = Math.min(pixels.width-1, Math.floor((bounds.x+(x+.5)/width*bounds.width)/sourceWidth*pixels.width));
    const py = Math.min(pixels.height-1, Math.floor((bounds.y+(y+.5)/height*bounds.height)/sourceHeight*pixels.height));
    cropped[y*width+x] = original[py*pixels.width+px];
  }
  return cropped;
}
