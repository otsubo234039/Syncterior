// 未確定の点も画面内の共通Undo/Redoで扱い、確定時・ツール切替では除く。
export function withoutSketchEdits(entries) {
  return entries.filter(entry => entry.kind !== 'sketch').map(entry => ({ ...entry, points: [], manual: false }));
}

export function recordDrawingEdit(entries, entry) {
  return [...entries.slice(-99), entry];
}

export function sameSketch(a, b) {
  return a.length === b.length && a.every((p,i) => Math.abs(p[0] - b[i][0]) <= 1e-9 && Math.abs(p[1] - b[i][1]) <= 1e-9);
}
