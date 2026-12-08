// OCRの再試行用。切り出し境界につながる暗い罫線だけを除くマスクを作る。
// 黒背景など画像の20%を超える連結成分は加工せず、原画像にも書き込まない。
export function ocrBorderInk(data, width, height) {
  const count = width * height;
  if (![width,height].every(n => Number.isInteger(n) && n > 0 && n <= 2048) || data?.length !== count * 4) return null;
  const mask = new Uint8Array(count), queue = new Int32Array(count);
  let head = 0, tail = 0;
  const add = index => {
    const at = index * 4;
    if (!mask[index] && data[at + 3] >= 128 && Math.max(data[at],data[at + 1],data[at + 2]) < 200) {
      mask[index] = 1; queue[tail++] = index;
    }
  };
  for (let x = 0; x < width; x++) { add(x); add((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { add(y * width); add(y * width + width - 1); }
  while (head < tail) {
    if (tail > count * .2) return null;
    const index = queue[head++], x = index % width;
    if (x > 0) add(index - 1);
    if (x < width - 1) add(index + 1);
    if (index >= width) add(index - width);
    if (index < count - width) add(index + width);
  }
  return tail ? mask : null;
}
