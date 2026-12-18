const labelCache = new WeakMap();

// 輪郭からの符号付き距離。辺上の余分な頂点や頂点の順序に依存しない。
export function roomBoundaryDistance([x, y], points) {
  let inside = false, distance = Infinity;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / length)) : 0;
    distance = Math.min(distance, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  });
  return (inside ? 1 : -1) * distance;
}

// 最大の内接円の中心を、上限付きの四分木探索で求める。
// 同程度の広さなら図形の中央に近い点を優先する。保存座標は変更しない。
export function roomLabelPoint(points) {
  const signature = JSON.stringify(points), cached = labelCache.get(points);
  if (cached?.signature === signature) return [...cached.point];
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const center = [(minX + maxX) / 2, (minY + maxY) / 2];
  const span = Math.max(maxX - minX, maxY - minY), precision = span / 512;
  const cell = (x, y, h) => {
    const d = roomBoundaryDistance([x, y], points);
    return { x, y, h, d, max: d + h * Math.SQRT2 };
  };
  let best = cell(...center, 0);
  // 極端に細い凹形でも、探索の打ち切り前に必ず内点を用意する。
  if (best.d <= 0) {
    const rows = [...new Set(ys)].sort((a, b) => a - b);
    const y = (rows[0] + rows[1]) / 2, crossings = [];
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      if ((a[1] > y) !== (b[1] > y)) crossings.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    });
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const seed = cell((crossings[i] + crossings[i + 1]) / 2, y, 0);
      if (seed.d > best.d) best = seed;
    }
  }
  const heap = [];
  const higher = (a, b) => a.max > b.max || (a.max === b.max && (a.x < b.x || (a.x === b.x && a.y < b.y)));
  const push = value => {
    heap.push(value); let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!higher(heap[i], heap[parent])) break;
      [heap[i], heap[parent]] = [heap[parent], heap[i]]; i = parent;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0;
      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1;
        if (child + 1 < heap.length && higher(heap[child + 1], heap[child])) child++;
        if (!higher(heap[child], heap[i])) break;
        [heap[i], heap[child]] = [heap[child], heap[i]]; i = child;
      }
    }
    return top;
  };
  push(cell(...center, span / 2));
  for (let count = 0; heap.length && count < 8192; count++) {
    const current = pop();
    const centrality = c => Math.hypot(c.x - center[0], c.y - center[1]);
    if (current.d > best.d + 1e-10 || (Math.abs(current.d - best.d) <= 1e-10 && centrality(current) < centrality(best))) best = current;
    if (current.max - best.d <= precision) continue;
    const h = current.h / 2;
    for (const dx of [-h, h]) for (const dy of [-h, h]) push(cell(current.x + dx, current.y + dy, h));
  }
  const point = [best.x, best.y];
  labelCache.set(points, { signature, point });
  return [...point];
}

// 文字幅を保守的に見積もり、狭い室では縮小と省略を使う。
export function roomLabelLayout(points, name, fontSize, areaText = '') {
  const point = roomLabelPoint(points);
  const width = Math.max(0, roomBoundaryDistance(point, points) * 1.8);
  const size = Math.max(fontSize * .75, Math.min(fontSize, width / Math.max(name.length, areaText.length * .6, 1)));
  const limit = Math.max(1, Math.floor(width / size));
  return { point, fontSize: size, areaText: areaText.length * .6 * size <= width ? areaText : '', name: name.length > limit ? `${name.slice(0, Math.max(0, limit - 1))}…` : name };
}
