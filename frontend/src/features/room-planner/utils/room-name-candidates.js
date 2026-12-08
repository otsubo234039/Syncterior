import { isRoomOutline } from './drawing-annotations.js';

export function pointInRoom([x, y], points) {
  return points.reduce((inside, p, i) => {
    const q = points[(i + 1) % points.length];
    return (p[1] > y) !== (q[1] > y) && x < (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) + p[0] ? !inside : inside;
  }, false);
}

// OCRの位置・信頼度は一時データ。対応する範囲内の語だけを候補にする。
export function roomNamesInOutline(words, points, plan) {
  if (!isRoomOutline(plan, points)) return [];
  return [...new Set(words.filter(word => pointInRoom([word.center[0] * plan.w, word.center[1] * plan.d], points))
    .sort((a,b) => b.confidence - a.confidence).map(word => word.name))];
}

export function roomOcrRegion(points, width, height) {
  const full = { x: 0, y: 0, width, height };
  if (!Array.isArray(points) || points.length < 3 || points.length > 64
    || !points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1))) return full;
  const xs = points.map(p => p[0] * width), ys = points.map(p => p[1] * height);
  const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
  const w = Math.ceil(Math.max(...xs)) - x, h = Math.ceil(Math.max(...ys)) - y;
  return w >= 8 && h >= 8 ? { x, y, width: w, height: h } : full;
}

export function extractRoomWords(blocks, width, height, rotation = 0) {
  const names = /ウォークインクローゼット|クローゼット|リビングダイニング|リビング|ダイニング|キッチン|バルコニー|ベランダ|洗面脱衣室|洗面所|洗面室|脱衣室|子供室|子供部屋|洋室|和室|浴室|寝室|居間|台所|玄関|廊下|納戸|収納|トイレ|書斎|洋(?=[\d(.]|$)|和(?=[\d(.]|$)|LDK|DK|WC|UB|BR/gi;
  const result = [];
  for (const block of blocks ?? []) for (const paragraph of block.paragraphs ?? []) for (const line of paragraph.lines ?? []) {
    const text = String(line.text ?? '').normalize('NFKC').replace(/\s/g, '');
    const box = line.bbox, confidence = line.confidence;
    if (!box || ![box.x0,box.y0,box.x1,box.y1,confidence].every(Number.isFinite) || confidence < 30
      || box.x0 < 0 || box.y0 < 0 || box.x1 > width || box.y1 > height || box.x1 <= box.x0 || box.y1 <= box.y0) continue;
    const x = (box.x0 + box.x1) / 2 / width, y = (box.y0 + box.y1) / 2 / height;
    // 一行に別室の名前が連結された場合、共通の中央座標を両室へ使わない。
    const matches = [...text.matchAll(names)];
    if (matches.length !== 1) continue;
    for (const match of matches) result.push({ name: ({ 洋: '洋室', 和: '和室', UB: '浴室', BR: '寝室' })[match[0].toUpperCase()] ?? (/^[a-z]+$/i.test(match[0]) ? match[0].toUpperCase() : match[0]),
      center: rotation === 90 ? [y, 1 - x] : rotation === 180 ? [1 - x,1 - y] : rotation === 270 ? [1 - y,x] : [x,y], confidence });
  }
  return result;
}
