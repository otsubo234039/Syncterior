// このファイルは自動生成です。手で直さないでください。
// 元: frontend/src/features/room-planner/utils/room-state.js・floor-plan.js・imported-furniture.js と data/plans.js
// 作り直し: backend で npm run build:rules(確認だけなら npm run check:rules)
// ../frontend/src/features/room-planner/data/plans.js
var plans = {
  studio: {
    name: "ワンルーム",
    w: 5.4,
    d: 4.2,
    h: 2.5,
    desc: "22.7㎡",
    doors: [{
      x: 1.8,
      z: 2.1,
      w: 0.9
    }]
  },
  "1ldk": {
    name: "1LDK",
    w: 7.2,
    d: 5.4,
    h: 2.5,
    desc: "38.9㎡",
    doors: [{
      x: 2.5,
      z: 2.7,
      w: 0.9
    }]
  },
  family: {
    name: "ファミリー",
    w: 8.4,
    d: 6.6,
    h: 2.6,
    desc: "55.4㎡",
    doors: [{
      x: 3,
      z: 3.3,
      w: 1
    }]
  }
};

// ../frontend/src/features/room-planner/utils/floor-plan.js
var CUSTOM_PLAN_KEY = "custom";
var ROOM_NAME_MAX_LENGTH = 10;
var EPSILON = 1e-7;
var finite = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
var fields = (value, keys) => value && typeof value === "object" && Object.keys(value).every((key) => keys.includes(key));
var validId = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
var wallLength = (wall) => Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
function polygonArea(points) {
  return Math.abs(points.reduce((area, point, i) => {
    const next = points[(i + 1) % points.length];
    return area + point[0] * next[1] - next[0] * point[1];
  }, 0)) / 2;
}
function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
function onSegment(a, b, p) {
  return Math.abs(cross(a, b, p)) < EPSILON && p[0] >= Math.min(a[0], b[0]) - EPSILON && p[0] <= Math.max(a[0], b[0]) + EPSILON && p[1] >= Math.min(a[1], b[1]) - EPSILON && p[1] <= Math.max(a[1], b[1]) + EPSILON;
}
function intersect(a, b, c, d) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0 || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}
function isSimplePolygon(points) {
  if (!Array.isArray(points) || points.length < 3 || points.length > 64 || !points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) || polygonArea(points) < 0.01) return false;
  for (let i = 0; i < points.length; i++) {
    const next = (i + 1) % points.length;
    if (Math.hypot(points[i][0] - points[next][0], points[i][1] - points[next][1]) < 0.02) return false;
    for (let j = i + 1; j < points.length; j++) {
      const after = (j + 1) % points.length;
      if (j === next || after === i) continue;
      if (intersect(points[i], points[next], points[j], points[after])) return false;
    }
  }
  return true;
}
function isFloorPlan(plan) {
  if (!fields(plan, ["version", "name", "w", "d", "h", "wallThickness", "floors", "walls", "annotations"]) || plan.version !== 1 || typeof plan.name !== "string" || !plan.name.trim() || plan.name.length > 80 || !finite(plan.w, 1, 100) || !finite(plan.d, 1, 100) || !finite(plan.h, 0.5, 10) || !finite(plan.wallThickness, 0.05, 1) || !Array.isArray(plan.floors) || plan.floors.length < 1 || plan.floors.length > 20 || !Array.isArray(plan.walls) || plan.walls.length > 300) return false;
  const point = (p) => Array.isArray(p) && p.length === 2 && finite(p[0], 0, plan.w) && finite(p[1], 0, plan.d);
  const ids = /* @__PURE__ */ new Set();
  const unique = (id) => validId(id) && !ids.has(id) && Boolean(ids.add(id));
  if (!plan.floors.every((floor) => fields(floor, ["id", "kind", "points"]) && unique(floor.id) && ["room", "balcony"].includes(floor.kind) && isSimplePolygon(floor.points) && floor.points.every(point))) return false;
  if (plan.annotations !== void 0) {
    const a = plan.annotations;
    if (!fields(a, ["rooms", "dimensions"]) || !Array.isArray(a.rooms) || a.rooms.length > 100 || !Array.isArray(a.dimensions) || a.dimensions.length > 200 || !a.rooms.every((room) => fields(room, ["id", "name", "points"]) && unique(room.id) && typeof room.name === "string" && room.name.trim().length > 0 && room.name.length <= ROOM_NAME_MAX_LENGTH && isSimplePolygon(room.points) && room.points.every(point)) || !a.dimensions.every((line) => fields(line, ["id", "start", "end"]) && unique(line.id) && point(line.start) && point(line.end) && wallLength(line) >= 0.02)) return false;
  }
  const coordinateEpsilon = Number.EPSILON * Math.max(plan.w, plan.d);
  return plan.walls.every((wall) => {
    if (!fields(wall, ["id", "start", "end", "openings", "thicknessRatio"]) || !unique(wall.id) || !point(wall.start) || !point(wall.end) || wall.thicknessRatio !== void 0 && !finite(wall.thicknessRatio, 0.1, 8) || wallLength(wall) < 0.02 - coordinateEpsilon || !Array.isArray(wall.openings) || wall.openings.length > 20) return false;
    const length = wallLength(wall);
    let edge = 0;
    return [...wall.openings].sort((a, b) => a?.offset - b?.offset).every((opening) => {
      if (!fields(opening, ["id", "kind", "offset", "width", "bottom", "height", "open", "color"]) || !unique(opening.id) || !["door", "window", "entrance", "glassdoor"].includes(opening.kind) || !finite(opening.offset, 0, length) || !finite(opening.width, 0.1, length + EPSILON) || !finite(opening.bottom, 0, plan.h) || !finite(opening.height, 0.1, plan.h) || opening.offset + opening.width > length + EPSILON || opening.bottom + opening.height > plan.h + EPSILON || opening.offset < edge - EPSILON || ["door", "entrance", "glassdoor"].includes(opening.kind) && opening.bottom !== 0 || opening.open !== void 0 && (!["door", "entrance", "glassdoor"].includes(opening.kind) || typeof opening.open !== "boolean") || opening.color !== void 0 && typeof opening.color !== "string") return false;
      edge = opening.offset + opening.width;
      return true;
    });
  });
}
function wallPieces(wall, plan) {
  const length = wallLength(wall);
  const dx = (wall.end[0] - wall.start[0]) / length;
  const dz = (wall.end[1] - wall.start[1]) / length;
  const pieces = [];
  const add = (from, to, bottom, top) => {
    if (to - from < EPSILON || top - bottom < EPSILON) return;
    const middle = (from + to) / 2;
    pieces.push({
      position: [wall.start[0] + dx * middle - plan.w / 2, (bottom + top) / 2, wall.start[1] + dz * middle - plan.d / 2],
      size: [to - from, top - bottom, plan.wallThickness * (wall.thicknessRatio ?? 1)],
      rotation: -Math.atan2(dz, dx)
    });
  };
  let offset = 0;
  for (const opening of [...wall.openings].sort((a, b) => a.offset - b.offset)) {
    add(offset, opening.offset, 0, plan.h);
    add(opening.offset, opening.offset + opening.width, 0, opening.bottom);
    add(opening.offset, opening.offset + opening.width, opening.bottom + opening.height, plan.h);
    offset = opening.offset + opening.width;
  }
  add(offset, length, 0, plan.h);
  return pieces;
}

// ../frontend/src/features/room-planner/data/catalog.js
var catalog = [{
  type: "sofa",
  name: "2人掛けソファ",
  category: "リビング・インテリア",
  w: 1.6,
  d: 0.82,
  h: 0.78,
  color: "#7f9b76"
}, {
  type: "bed",
  name: "ダブルベッド",
  category: "寝室",
  w: 1.4,
  d: 2,
  h: 0.48,
  color: "#a98a72"
}, {
  type: "table",
  name: "ローテーブル",
  category: "リビング・インテリア",
  surface: true,
  w: 1,
  d: 0.55,
  h: 0.38,
  color: "#b88b62"
}, {
  type: "desk",
  name: "デスク",
  category: "寝室",
  surface: true,
  w: 1.2,
  d: 0.6,
  h: 0.74,
  color: "#a99176"
}, {
  type: "shelf",
  name: "棚",
  category: "リビング・インテリア",
  surface: true,
  w: 0.9,
  d: 0.35,
  h: 1.8,
  shelfTiers: 4,
  shelfInsetX: 0.1,
  shelfInsetZ: 0.08,
  color: "#a9825a"
}, {
  type: "chair",
  name: "ダイニングチェア",
  category: "リビング・インテリア",
  w: 0.48,
  d: 0.5,
  h: 0.82,
  color: "#d1a879"
}, {
  type: "tvstand",
  name: "テレビ台",
  category: "家電",
  surface: true,
  w: 1.2,
  d: 0.36,
  h: 0.4,
  color: "#6e5138"
}, {
  type: "tv",
  name: "テレビ",
  category: "家電",
  tabletop: true,
  w: 1,
  d: 0.06,
  h: 0.55,
  color: "#25292d"
}, {
  type: "fridge",
  name: "冷蔵庫",
  category: "家電",
  w: 0.62,
  d: 0.68,
  h: 1.75,
  color: "#c9d1d4"
}, {
  type: "lamp",
  name: "フロアランプ",
  category: "リビング・インテリア",
  w: 0.32,
  d: 0.32,
  h: 1.55,
  color: "#d4b86c"
}, {
  type: "rug",
  name: "ラグ",
  category: "リビング・インテリア",
  flat: true,
  w: 1.8,
  d: 1.2,
  h: 0.03,
  color: "#b7a184"
}, {
  type: "carpet",
  name: "カーペット",
  category: "リビング・インテリア",
  flat: true,
  w: 0.9,
  d: 1.8,
  h: 0.035,
  color: "#93a184"
}, {
  type: "window",
  name: "窓",
  category: "リビング・インテリア",
  wallMount: true,
  w: 1.2,
  d: 0.08,
  h: 1.2,
  color: "#f2f0ea"
}, {
  type: "frame",
  name: "額縁",
  category: "リビング・インテリア",
  wallMount: true,
  w: 0.55,
  d: 0.05,
  h: 0.7,
  color: "#7a5236"
}, {
  type: "plant",
  name: "観葉植物",
  category: "リビング・インテリア",
  tabletop: true,
  w: 0.42,
  d: 0.42,
  h: 1.1,
  color: "#5d7a4e"
}, {
  type: "tablelamp",
  name: "卓上ランプ",
  category: "リビング・インテリア",
  tabletop: true,
  w: 0.18,
  d: 0.18,
  h: 0.42,
  color: "#d9b380"
}, {
  type: "washing",
  name: "洗濯機",
  category: "家電",
  w: 0.55,
  d: 0.55,
  h: 0.85,
  color: "#e8ecee"
}, {
  type: "partition",
  name: "仕切り壁",
  category: "造作",
  wallBacked: true,
  w: 2.4,
  d: 0.12,
  h: 2.4,
  color: "#ece5d8"
}, {
  type: "door",
  name: "扉",
  category: "造作",
  wallMount: true,
  mountY: 1,
  w: 0.9,
  d: 0.08,
  h: 2,
  color: "#7a5c3d"
}, {
  type: "glassdoor",
  name: "ガラス引き戸",
  category: "造作",
  wallMount: true,
  mountY: 1,
  w: 1.8,
  d: 0.06,
  h: 2,
  color: "#cfd6da"
}, {
  type: "floor",
  name: "床パネル",
  category: "造作",
  flat: true,
  w: 1,
  d: 1,
  h: 0.02,
  color: "#cfc4ae"
}, {
  type: "hallfloor",
  name: "廊下の床",
  category: "造作",
  flat: true,
  w: 1.2,
  d: 3.6,
  h: 0.02,
  color: "#d8c6a5"
}, {
  type: "outlet",
  name: "コンセント",
  category: "造作",
  wallMount: true,
  variant: "2",
  w: 0.14,
  d: 0.05,
  h: 0.14,
  color: "#e8e6e0"
}, {
  type: "aircon",
  name: "エアコン",
  category: "家電",
  wallMount: true,
  mountY: 2.1,
  w: 0.9,
  d: 0.28,
  h: 0.32,
  color: "#e8ecee"
}, {
  type: "vacuum",
  name: "掃除機",
  category: "家電",
  w: 0.34,
  d: 0.4,
  h: 0.95,
  color: "#5c6268"
}, {
  type: "fan",
  name: "扇風機",
  category: "家電",
  w: 0.42,
  d: 0.42,
  h: 0.85,
  color: "#dfe3e6"
}, {
  type: "humidifier",
  name: "加湿器",
  category: "家電",
  tabletop: true,
  w: 0.22,
  d: 0.22,
  h: 0.35,
  color: "#bcd0d8"
}, {
  type: "microwave",
  name: "電子レンジ",
  category: "家電",
  tabletop: true,
  w: 0.5,
  d: 0.4,
  h: 0.3,
  color: "#d7dcdf"
}, {
  type: "speaker",
  name: "スピーカー",
  category: "家電",
  tabletop: true,
  w: 0.18,
  d: 0.18,
  h: 0.24,
  color: "#3c4043"
}, {
  type: "books",
  name: "本・書類",
  category: "リビング・インテリア",
  tabletop: true,
  w: 0.32,
  d: 0.24,
  h: 0.14,
  color: "#8a5a44"
}, {
  type: "clock",
  name: "置き時計",
  category: "リビング・インテリア",
  tabletop: true,
  w: 0.16,
  d: 0.1,
  h: 0.2,
  color: "#4c4f52"
}, {
  type: "monitor",
  name: "モニター",
  category: "家電",
  tabletop: true,
  w: 0.55,
  d: 0.2,
  h: 0.45,
  color: "#2c2f33"
}, {
  type: "laptop",
  name: "ノートPC",
  category: "家電",
  tabletop: true,
  w: 0.34,
  d: 0.23,
  h: 0.22,
  color: "#3c4147"
}, {
  type: "desktop",
  name: "PC本体",
  category: "家電",
  w: 0.22,
  d: 0.48,
  h: 0.45,
  color: "#dfe3e6"
}, {
  type: "keyboard",
  name: "キーボード",
  category: "家電",
  tabletop: true,
  w: 0.45,
  d: 0.15,
  h: 0.03,
  color: "#3c4147"
}];

// ../frontend/src/features/room-planner/utils/floor-plan-furniture.js
var EPS = 1e-8;
var catalogFlags = new Map(catalog.map((entry) => [entry.type, entry]));
var hasFurnitureFlag = (item, key) => item?.[key] === true || catalogFlags.get(item?.type)?.[key] === true;
var surfaceItems = (items) => (items ?? []).filter((item) => hasFurnitureFlag(item, "surface"));
var shelfTierInfo = (surface) => {
  const entry = catalogFlags.get(surface?.type);
  const tiers = Number.isInteger(entry?.shelfTiers) && entry.shelfTiers > 0 ? entry.shelfTiers : 0;
  if (!tiers || !Number.isFinite(surface.h)) return null;
  return {
    tiers,
    levelYs: Array.from({ length: tiers }, (_, i) => surface.h * (i + 1) / (tiers + 1)),
    gap: surface.h / (tiers + 1),
    insetX: Number.isFinite(entry.shelfInsetX) ? entry.shelfInsetX : 0.1,
    insetZ: Number.isFinite(entry.shelfInsetZ) ? entry.shelfInsetZ : 0.08
  };
};
var shelfSupportBase = (surface, shelf, item) => {
  const requested = item.shelfLevel === void 0 ? 0 : item.shelfLevel;
  const level = Number.isInteger(requested) && requested >= 0 && requested < shelf.tiers && item.h <= shelf.gap - 0.02 ? requested : -1;
  return {
    base: level >= 0 ? shelf.levelYs[level] : surface.h,
    tierIndex: level >= 0 ? level : null,
    usableW: level >= 0 ? surface.w - shelf.insetX : surface.w,
    usableD: level >= 0 ? surface.d - shelf.insetZ : surface.d
  };
};
var cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];
var sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
function corners(x, z, w, d, rotation) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
}
function contains(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j], b = polygon[i], edge = sub(b, a), delta = sub(point, a);
    if (Math.abs(cross2(edge, delta)) < EPS && delta[0] * edge[0] + delta[1] * edge[1] >= -EPS && delta[0] * edge[0] + delta[1] * edge[1] <= edge[0] ** 2 + edge[1] ** 2 + EPS) return true;
    if (a[1] > point[1] !== b[1] > point[1] && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function polygonContained(rect, polygon) {
  if (!rect.every((point) => contains(point, polygon))) return false;
  return rect.every((a, i) => {
    const edge = sub(rect[(i + 1) % rect.length], a), cuts = [0, 1];
    polygon.forEach((b, j) => {
      const other = sub(polygon[(j + 1) % polygon.length], b), denominator = cross2(edge, other);
      if (Math.abs(denominator) < EPS) return;
      const delta = sub(b, a), t = cross2(delta, other) / denominator, u = cross2(delta, edge) / denominator;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    });
    cuts.sort((a2, b) => a2 - b);
    return cuts.slice(1).every((t, j) => {
      const middle = (t + cuts[j]) / 2;
      return contains([a[0] + edge[0] * middle, a[1] + edge[1] * middle], polygon);
    });
  });
}
function overlaps(a, b) {
  return [...a, ...b].every((point, i) => {
    const polygon = i < 4 ? a : b, index = i % 4, edge = sub(polygon[(index + 1) % 4], point);
    const axis = [-edge[1], edge[0]];
    const project = (poly) => poly.map((p) => p[0] * axis[0] + p[1] * axis[1]);
    const pa = project(a), pb = project(b);
    return Math.min(...pa) < Math.max(...pb) - EPS && Math.min(...pb) < Math.max(...pa) - EPS;
  });
}
var validRect = (item) => item && ["x", "z", "w", "d", "rot"].every((key) => Number.isFinite(item[key])) && item.w > 0 && item.d > 0;
function furnitureSupport(item, surfaces) {
  if (!hasFurnitureFlag(item, "tabletop") || hasFurnitureFlag(item, "wallMount") || item.wallBacked === true || !validRect(item)) return null;
  const rect = corners(item.x, item.z, item.w, item.d, item.rot);
  let support = null, area = Infinity;
  for (const other of surfaces ?? []) {
    if (!other || other === item || !hasFurnitureFlag(other, "surface") || other.wallBacked === true || hasFurnitureFlag(other, "flat") || hasFurnitureFlag(other, "wallMount") || !validRect(other)) continue;
    const shelf = shelfTierInfo(other);
    const c = Math.cos(other.rot), s = Math.sin(other.rot);
    const fits = (uw, ud) => rect.every(([x, z]) => {
      const dx = x - other.x, dz = z - other.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      return Math.abs(lx) <= uw / 2 + EPS && Math.abs(lz) <= ud / 2 + EPS;
    });
    const topTarget = { base: other.h, tierIndex: null, usableW: other.w, usableD: other.d };
    const target = shelf ? shelfSupportBase(other, shelf, item) : topTarget;
    const chosen = shelf && !fits(target.usableW, target.usableD) ? topTarget : target;
    if (!fits(chosen.usableW, chosen.usableD)) continue;
    if (other.w * other.d < area) {
      support = shelf ? { ...other, h: chosen.base, tierIndex: chosen.tierIndex, shelfTiers: shelf.tiers } : other;
      area = other.w * other.d;
    }
  }
  return support;
}
function snapFurnitureToSurface(item, surfaces) {
  if (!hasFurnitureFlag(item, "tabletop") || !validRect(item)) return null;
  const rel = item.rot;
  let best = null, bestDistance = Infinity;
  for (const surface of surfaces ?? []) {
    if (!surface || surface === item || !hasFurnitureFlag(surface, "surface") || surface.wallBacked === true || hasFurnitureFlag(surface, "flat") || hasFurnitureFlag(surface, "wallMount") || !validRect(surface)) continue;
    const sc = Math.cos(surface.rot), ss = Math.sin(surface.rot);
    const dx = item.x - surface.x, dz = item.z - surface.z;
    const lx = dx * sc - dz * ss, lz = dx * ss + dz * sc;
    const delta = rel - surface.rot;
    const dc = Math.cos(delta), ds = Math.sin(delta);
    const ex = (item.w * Math.abs(dc) + item.d * Math.abs(ds)) / 2;
    const ez = (item.w * Math.abs(ds) + item.d * Math.abs(dc)) / 2;
    const shelf = shelfTierInfo(surface);
    const usableW = shelf ? surface.w - shelf.insetX : surface.w;
    const usableD = shelf ? surface.d - shelf.insetZ : surface.d;
    const limX = usableW / 2 - ex, limZ = usableD / 2 - ez;
    if (limX < -EPS || limZ < -EPS) continue;
    if (Math.abs(lx) > usableW / 2 + ex + EPS || Math.abs(lz) > usableD / 2 + ez + EPS) continue;
    const cx = Math.min(Math.max(lx, -limX), limX);
    const cz = Math.min(Math.max(lz, -limZ), limZ);
    const distance = (cx - lx) ** 2 + (cz - lz) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: surface.x + cx * sc + cz * ss, z: surface.z - cx * ss + cz * sc };
    }
  }
  return best ? { ...item, ...best } : null;
}
var itemBase = (item, surfaces) => furnitureSupport(item, surfaces)?.h ?? 0;
var heightOverlap = (a, b, surfaces) => {
  const aBase = itemBase(a, surfaces), bBase = itemBase(b, surfaces);
  const aH = Number.isFinite(a.h) && a.h > 0 ? a.h : 0;
  const bH = Number.isFinite(b.h) && b.h > 0 ? b.h : 0;
  return Math.min(aBase + aH, bBase + bH) - Math.max(aBase, bBase) > EPS;
};
function furnitureRectanglesOverlap(a, b, items = null) {
  if (a.id && b.id && a.id === b.id) return false;
  if (hasFurnitureFlag(a, "flat") || hasFurnitureFlag(b, "flat") || hasFurnitureFlag(a, "wallMount") || hasFurnitureFlag(b, "wallMount")) return false;
  if (!validRect(a) || !validRect(b)) return false;
  if (items) {
    const surfaces = surfaceItems(items);
    if (furnitureSupport(a, surfaces)?.id === b.id || furnitureSupport(b, surfaces)?.id === a.id) return false;
    if (!heightOverlap(a, b, surfaces)) return false;
  }
  return overlaps(
    corners(a.x, a.z, a.w, a.d, a.rot),
    corners(b.x, b.z, b.w, b.d, b.rot)
  );
}
function fitsFloorPlan(item, plan, pieces) {
  if (!["x", "z", "w", "d", "h", "rot"].every((key) => Number.isFinite(item[key])) || item.w <= 0 || item.d <= 0 || item.h <= 0) return false;
  const rect = corners(item.x, item.z, item.w, item.d, item.rot);
  const drawing = rect.map(([x, z]) => [x + plan.w / 2, z + plan.d / 2]);
  if (!plan.floors.some((floor) => polygonContained(drawing, floor.points))) return false;
  return !(pieces ?? plan.walls.flatMap((wall) => wallPieces(wall, plan))).some((piece) => piece.position[1] - piece.size[1] / 2 < item.h - EPS && overlaps(rect, corners(piece.position[0], piece.position[2], piece.size[0], piece.size[2], piece.rotation)));
}
function slideFurnitureAlongWalls(item, previous, plan) {
  const pieces = plan.walls.flatMap((wall) => wallPieces(wall, plan));
  const maxCorrection = Math.hypot(item.x - previous.x, item.z - previous.z);
  let candidate = item;
  for (let iteration = 0; iteration < 4; iteration++) {
    const rect = corners(candidate.x, candidate.z, candidate.w, candidate.d, candidate.rot);
    const piece = pieces.find((value) => value.position[1] - value.size[1] / 2 < item.h - EPS && overlaps(rect, corners(value.position[0], value.position[2], value.size[0], value.size[2], value.rotation)));
    if (!piece) return fitsFloorPlan(candidate, plan, pieces) ? candidate : null;
    const c = Math.cos(piece.rotation), s = Math.sin(piece.rotation);
    const corrections = [[c, -s, piece.size[0] / 2], [s, c, piece.size[2] / 2]].map(([nx, nz, half]) => {
      const before = (previous.x - piece.position[0]) * nx + (previous.z - piece.position[2]) * nz;
      const extent = item.w / 2 * Math.abs(Math.cos(item.rot) * nx - Math.sin(item.rot) * nz) + item.d / 2 * Math.abs(Math.sin(item.rot) * nx + Math.cos(item.rot) * nz);
      const distance = (candidate.x - piece.position[0]) * nx + (candidate.z - piece.position[2]) * nz;
      const offset = (before < 0 ? -1 : 1) * (half + extent + EPS) - distance;
      return { x: candidate.x + nx * offset, z: candidate.z + nz * offset, distance: Math.abs(offset) };
    }).sort((a, b) => a.distance - b.distance);
    const correction = corrections[0];
    candidate = { ...candidate, x: correction.x, z: correction.z };
    if (Math.hypot(candidate.x - item.x, candidate.z - item.z) > maxCorrection + EPS * 4) return null;
  }
  return fitsFloorPlan(candidate, plan, pieces) ? candidate : null;
}

// ../frontend/src/features/room-planner/utils/furniture-bounds.js
function constrainFurnitureToRoom(item, plan, previous) {
  if (!plan || ![item.w, item.d, item.rot, item.x, item.z, plan.w, plan.d].every(Number.isFinite) || item.w <= 0 || item.d <= 0 || plan.w <= 0 || plan.d <= 0) return null;
  const cos = Math.abs(Math.cos(item.rot));
  const sin = Math.abs(Math.sin(item.rot));
  const halfWidth = (item.w * cos + item.d * sin) / 2;
  const halfDepth = (item.w * sin + item.d * cos) / 2;
  const limitX = plan.w / 2 - halfWidth;
  const limitZ = plan.d / 2 - halfDepth;
  if (limitX < -1e-10 || limitZ < -1e-10) return null;
  const clamp = (value, limit) => Math.max(-Math.max(0, limit), Math.min(Math.max(0, limit), value));
  const bounded = { ...item, x: clamp(item.x, limitX), z: clamp(item.z, limitZ) };
  if (!plan.floors || fitsFloorPlan(bounded, plan)) return bounded;
  return previous ? slideFurnitureAlongWalls(bounded, previous, plan) : null;
}

// ../frontend/src/features/room-planner/utils/imported-furniture.js
var MODEL_UP_AXES = ["y", "z", "x", "-y", "-z", "-x"];
var hasImportedFurniture = (room) => room.items.some((item) => item.type === "model");
var isModelReference = (item) => /^[a-f0-9]{64}$/.test(item.assetId) && MODEL_UP_AXES.includes(item.modelUp) && Number.isInteger(item.modelFront) && item.modelFront >= 0 && item.modelFront <= 3;
function modelDimensionsValid(item) {
  return ["w", "d", "h"].every((key) => Number.isFinite(item[key]) && item[key] >= 0.02 && item[key] <= 20);
}

// ../frontend/src/features/room-planner/utils/wall-items.js
var TWO_PI = Math.PI * 2;
var EPS2 = 1e-9;
var isWallBackedItem = (item) => item?.wallBacked === true;
function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j], b = polygon[i];
    const cross3 = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
    if (Math.abs(cross3) < EPS2 && point[0] >= Math.min(a[0], b[0]) - EPS2 && point[0] <= Math.max(a[0], b[0]) + EPS2 && point[1] >= Math.min(a[1], b[1]) - EPS2 && point[1] <= Math.max(a[1], b[1]) + EPS2) return true;
    if (a[1] > point[1] !== b[1] > point[1] && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
var orient = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function segmentsConflict(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d);
  const o3 = orient(c, d, a), o4 = orient(c, d, b);
  if ((o1 > EPS2 && o2 < -EPS2 || o1 < -EPS2 && o2 > EPS2) && (o3 > EPS2 && o4 < -EPS2 || o3 < -EPS2 && o4 > EPS2)) return true;
  if (Math.abs(o1) < EPS2 && Math.abs(o2) < EPS2) {
    const axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
    const lo = Math.min(a[axis], b[axis]), hi = Math.max(a[axis], b[axis]);
    const cLo = Math.min(c[axis], d[axis]), cHi = Math.max(c[axis], d[axis]);
    return Math.min(hi, cHi) - Math.max(lo, cLo) > EPS2;
  }
  return false;
}
function doorOpening(length, itemId, plan) {
  const width = Math.min(0.9, length * 0.6);
  return { id: `opening-${itemId}`, kind: "door", offset: (length - width) / 2, width, bottom: 0, height: Math.min(2, plan.h) };
}
function wallFromItem(item, plan, existingWall) {
  const cx = item.x + plan.w / 2;
  const cz = item.z + plan.d / 2;
  const dx = Math.cos(item.rot), dz = -Math.sin(item.rot);
  const half = item.w / 2;
  return {
    id: existingWall?.id ?? item.wallId ?? `wall-${item.id}`,
    start: [cx - dx * half, cz - dz * half],
    end: [cx + dx * half, cz + dz * half],
    openings: existingWall?.openings ?? (item.type === "doorwall" ? [doorOpening(item.w, item.id, plan)] : [])
  };
}
var clampPoint = (plan, p) => [Math.min(plan.w, Math.max(0, p[0])), Math.min(plan.d, Math.max(0, p[1]))];
function clampWall(wall, plan) {
  return { ...wall, start: clampPoint(plan, wall.start), end: clampPoint(plan, wall.end) };
}
function poseFromWall(wall, plan) {
  const dx = wall.end[0] - wall.start[0], dz = wall.end[1] - wall.start[1];
  const rot = (Math.atan2(-dz, dx) % TWO_PI + TWO_PI) % TWO_PI;
  return {
    x: (wall.start[0] + wall.end[0]) / 2 - plan.w / 2,
    z: (wall.start[1] + wall.end[1]) / 2 - plan.d / 2,
    rot,
    w: Math.hypot(dx, dz),
    d: plan.wallThickness * (wall.thicknessRatio ?? 1),
    h: plan.h
  };
}
var BOUNDS_EPSILON = 1e-6;
var inPlanBounds = (plan, p) => p[0] >= -BOUNDS_EPSILON && p[0] <= plan.w + BOUNDS_EPSILON && p[1] >= -BOUNDS_EPSILON && p[1] <= plan.d + BOUNDS_EPSILON;
var insideFloors = (plan, p) => plan.floors.some((floor) => pointInPolygon(p, floor.points));
function edgesOf(points) {
  return points.map((point, i) => [point, points[(i + 1) % points.length]]);
}
function wallSegmentFits(item, plan, ignoreWallId) {
  const wall = wallFromItem(item, plan);
  if (![wall.start, wall.end].every((p) => inPlanBounds(plan, p)) || wallLength(wall) < 0.02 - EPS2) return false;
  const middle = [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2];
  if (![wall.start, wall.end, middle].every((p) => insideFloors(plan, p))) return false;
  for (const floor of plan.floors) {
    if (edgesOf(floor.points).some(([a, b]) => segmentsConflict(wall.start, wall.end, a, b))) return false;
  }
  return !(plan.walls ?? []).some((other) => other.id !== ignoreWallId && segmentsConflict(wall.start, wall.end, other.start, other.end));
}
function wallItemUpdate(item, plan) {
  const existing = plan?.walls?.find((wall2) => wall2.id === item.wallId);
  if (!existing) return null;
  if (!wallSegmentFits(item, plan, item.wallId)) return null;
  const wall = clampWall(wallFromItem(item, plan, existing), plan);
  const length = wallLength(wall);
  const openingsFit = wall.openings.every((opening) => opening.offset >= -EPS2 && opening.offset + opening.width <= length + EPS2 && opening.bottom + opening.height <= plan.h + EPS2);
  if (!openingsFit) return null;
  return { item: { ...item, ...poseFromWall(wall, plan) }, wall };
}
function buildWallItem(item, plan) {
  if (plan.walls.length >= 300 || !wallSegmentFits(item, plan)) return null;
  const wall = clampWall(wallFromItem(item, plan), plan);
  return { item: { ...item, wallId: wall.id, ...poseFromWall(wall, plan) }, wall };
}
function syncWallItems(items, plan) {
  return items.flatMap((item) => {
    if (!isWallBackedItem(item)) return [item];
    const wall = plan.walls.find((value) => value.id === item.wallId);
    return wall ? [{ ...item, ...poseFromWall(wall, plan) }] : [];
  });
}
function wallItemConsistent(item, plan) {
  if (!plan || typeof item.wallId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.wallId)) return false;
  const wall = plan.walls.find((value) => value.id === item.wallId);
  if (!wall) return false;
  const pose = poseFromWall(wall, plan);
  const rot = (item.rot % TWO_PI + TWO_PI) % TWO_PI;
  return Math.abs(pose.x - item.x) < 1e-6 && Math.abs(pose.z - item.z) < 1e-6 && Math.abs(pose.rot - rot) < 1e-6 && ["w", "d", "h"].every((key) => Math.abs(pose[key] - item[key]) < 1e-6);
}

// ../frontend/src/features/room-planner/utils/wall-mount.js
var EPS3 = 1e-8;
var PRESET_WALL_HALF = 0.045;
function mountWalls(plan) {
  if (plan.floors) {
    return plan.walls.map((wall) => ({
      id: wall.id,
      ax: wall.start[0] - plan.w / 2,
      az: wall.start[1] - plan.d / 2,
      bx: wall.end[0] - plan.w / 2,
      bz: wall.end[1] - plan.d / 2,
      half: plan.wallThickness * (wall.thicknessRatio ?? 1) / 2,
      margin: 0
    })).filter((wall) => Math.hypot(wall.bx - wall.ax, wall.bz - wall.az) > EPS3);
  }
  const w = plan.w / 2, d = plan.d / 2;
  return [
    { id: "north", ax: -w, az: -d, bx: w, bz: -d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF },
    { id: "south", ax: -w, az: d, bx: w, bz: d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF },
    { id: "west", ax: -w, az: -d, bx: -w, bz: d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF },
    { id: "east", ax: w, az: -d, bx: w, bz: d, half: PRESET_WALL_HALF, margin: PRESET_WALL_HALF }
  ];
}
function wallMetrics(wall) {
  const dx = wall.bx - wall.ax, dz = wall.bz - wall.az;
  const length = Math.hypot(dx, dz);
  return { dx: dx / length, dz: dz / length, length };
}
function projectOnWall(item, wall) {
  const { dx, dz, length } = wallMetrics(wall);
  const raw = (item.x - wall.ax) * dx + (item.z - wall.az) * dz;
  const lo = item.w / 2 + wall.margin;
  const hi = length - item.w / 2 - wall.margin;
  if (hi < lo - EPS3) return null;
  return { s: Math.min(hi, Math.max(lo, raw)), lo, hi };
}
function distanceToWall(item, wall) {
  const { dx, dz, length } = wallMetrics(wall);
  const along = Math.min(length, Math.max(0, (item.x - wall.ax) * dx + (item.z - wall.az) * dz));
  return Math.hypot(item.x - (wall.ax + dx * along), item.z - (wall.az + dz * along));
}
function poseOnWall(item, wall, s, side) {
  const { dx, dz } = wallMetrics(wall);
  const nx = -dz * side, nz = dx * side;
  const reach = item.type === "glassdoor" ? wall.half : wall.half + item.d / 2;
  return {
    x: wall.ax + dx * s + nx * reach,
    z: wall.az + dz * s + nz * reach,
    rot: (Math.atan2(nx, nz) + Math.PI * 2) % (Math.PI * 2)
  };
}
function poseValid(item, pose, plan) {
  const candidate = { ...item, ...pose };
  if (plan.floors) return fitsFloorPlan(candidate, plan);
  const bounded = constrainFurnitureToRoom(candidate, plan);
  return Boolean(bounded) && Math.abs(bounded.x - candidate.x) < 1e-9 && Math.abs(bounded.z - candidate.z) < 1e-9;
}
function sCandidates(proj) {
  const mid = (proj.lo + proj.hi) / 2;
  const span = proj.hi - proj.lo;
  return [...new Set([
    proj.s,
    mid,
    proj.lo,
    proj.hi,
    proj.lo + span * 0.25,
    proj.lo + span * 0.75
  ].map((s) => Math.min(proj.hi, Math.max(proj.lo, s))))].sort((a, b) => Math.abs(a - proj.s) - Math.abs(b - proj.s));
}
function findWallMountPosition(item, plan, acceptPose = () => true) {
  if (!plan || ![item.x, item.z, item.w, item.d].every(Number.isFinite) || item.w <= 0 || item.d <= 0) return null;
  const walls = mountWalls(plan).map((wall) => ({ wall, proj: projectOnWall(item, wall) })).filter((entry) => entry.proj).sort((a, b) => distanceToWall(item, a.wall) - distanceToWall(item, b.wall));
  for (const { wall, proj } of walls) {
    for (const s of sCandidates(proj)) {
      for (const side of [1, -1]) {
        const pose = poseOnWall(item, wall, s, side);
        if (acceptPose(pose) && poseValid(item, pose, plan)) return pose;
      }
    }
  }
  return null;
}
var normRot = (rot) => (rot % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
function rotateWallMountPose(item, plan) {
  const poses = [];
  for (const wall of mountWalls(plan)) {
    const proj = projectOnWall(item, wall);
    if (!proj) continue;
    for (const side of [1, -1]) {
      const pose = poseOnWall(item, wall, proj.s, side);
      if (poseValid(item, pose, plan)) poses.push(pose);
    }
  }
  if (!poses.length) return null;
  const current = poses.findIndex((pose) => Math.abs(normRot(pose.rot) - normRot(item.rot)) < 0.05) ?? poses.findIndex((pose) => Math.hypot(pose.x - item.x, pose.z - item.z) < 0.5) ?? 0;
  return poses[(current + 1) % poses.length];
}

// ../frontend/src/features/room-planner/utils/room-state.js
var WALL_ITEM_TYPES = ["partition", "doorwall"];
var MAX_ROOM_MEMO_LENGTH = 2e3;
function isRoomMemo(value) {
  return typeof value === "string" && value.length <= MAX_ROOM_MEMO_LENGTH;
}
function applyRoomOperation(room, operation) {
  switch (operation.type) {
    case "change-plan": {
      if (operation.planKey === CUSTOM_PLAN_KEY ? !isFloorPlan(operation.customPlan) || !Array.isArray(operation.items) : !Object.hasOwn(plans, operation.planKey)) return room;
      const items = operation.planKey === CUSTOM_PLAN_KEY ? syncWallItems(operation.items, operation.customPlan) : operation.items;
      if (operation.planKey === CUSTOM_PLAN_KEY && !isRoomLayout({ planKey: operation.planKey, customPlan: operation.customPlan, items })) return room;
      const { customPlan, ...previous } = room;
      return {
        ...previous,
        planKey: operation.planKey,
        items,
        ...isRoomMemo(operation.memo) ? { memo: operation.memo } : {},
        ...operation.planKey === CUSTOM_PLAN_KEY ? { customPlan: operation.customPlan } : {}
      };
    }
    case "set-memo":
      return isRoomMemo(operation.memo) ? { ...room, memo: operation.memo } : room;
    case "add":
      if (isWallBackedItem(operation.item)) {
        if (room.planKey !== CUSTOM_PLAN_KEY) return room;
        const built = buildWallItem(operation.item, room.customPlan);
        if (!built) return room;
        const customPlan = { ...room.customPlan, walls: [...room.customPlan.walls, built.wall] };
        if (!isRoomLayout({ ...room, customPlan, items: [...room.items, built.item] })) return room;
        return room.items.some((item) => item.id === built.item.id) ? room : { ...room, customPlan, items: [...room.items, built.item] };
      }
      if (room.planKey === CUSTOM_PLAN_KEY && !isRoomLayout({ ...room, items: [...room.items, operation.item] })) return room;
      if (room.items.some((item) => furnitureRectanglesOverlap(item, operation.item, [...room.items, operation.item]))) return room;
      if (!isRoomLayout({ ...room, items: [...room.items, operation.item] })) return room;
      return room.items.some((item) => item.id === operation.item.id) ? room : { ...room, items: [...room.items, operation.item] };
    case "remove": {
      const removed = room.items.find((item) => item.id === operation.id);
      const items = room.items.filter((item) => item.id !== operation.id);
      if (removed && isWallBackedItem(removed) && room.customPlan) {
        return { ...room, customPlan: {
          ...room.customPlan,
          walls: room.customPlan.walls.filter((wall) => wall.id !== removed.wallId)
        }, items };
      }
      if (removed?.surface === true && items.some((item, index) => items.slice(index + 1).some((other) => isWallBackedItem(item) && isWallBackedItem(other) || furnitureRectanglesOverlap(item, other, items)))) return room;
      return { ...room, items };
    }
    case "update":
    case "rotate": {
      if (operation.type === "update") {
        const patch = operation.patch ?? {};
        if (Object.keys(patch).length > 0 && Object.keys(patch).every((key) => key === "color" || key === "variant") && room.items.some((item) => item.id === operation.id)) {
          return { ...room, items: room.items.map((item) => item.id === operation.id ? { ...item, ...patch } : item) };
        }
      }
      const wallUpdates = /* @__PURE__ */ new Map();
      const layoutPlan = room.planKey === CUSTOM_PLAN_KEY ? room.customPlan : plans[room.planKey];
      const items = room.items.map((item) => {
        if (item.id !== operation.id) return item;
        const next = operation.type === "rotate" ? { ...item, rot: (item.rot + Math.PI / 2) % (Math.PI * 2) } : { ...item, ...operation.patch };
        if (operation.type === "update" && operation.patch && ["w", "d", "h"].some((key) => Object.hasOwn(operation.patch, key)) && !modelDimensionsValid(next)) return item;
        if (item.wallMount === true) {
          const pose = operation.type === "rotate" ? rotateWallMountPose(item, layoutPlan) : findWallMountPosition(next, layoutPlan);
          return pose ? { ...next, ...pose } : item;
        }
        if (isWallBackedItem(item)) {
          const next2 = { ...operation.type === "rotate" ? { ...item, rot: (item.rot + Math.PI / 2) % (Math.PI * 2) } : { ...item, ...operation.patch }, wallId: item.wallId, wallBacked: item.wallBacked, type: item.type };
          const synced = wallItemUpdate(next2, room.customPlan);
          if (!synced || room.items.some((other) => other.id !== item.id && !isWallBackedItem(other) && furnitureRectanglesOverlap(synced.item, other, room.items))) return item;
          wallUpdates.set(synced.wall.id, synced.wall);
          return synced.item;
        }
        const slide = room.planKey === CUSTOM_PLAN_KEY && operation.type === "update" && operation.slideAlongWalls === true && Object.keys(operation.patch).every((key) => ["x", "z"].includes(key));
        const bounded = constrainFurnitureToRoom(next, layoutPlan, slide ? item : void 0) ?? item;
        const snapped = bounded !== item && hasFurnitureFlag(item, "tabletop") ? snapFurnitureToSurface(bounded, surfaceItems(room.items)) ?? bounded : bounded;
        const context = room.items.map((entry) => entry.id === item.id ? snapped : entry);
        return context.some((other) => other.id !== item.id && furnitureRectanglesOverlap(snapped, other, context)) ? item : snapped;
      });
      if (room.items.some((entry) => entry.id === operation.id && entry.surface === true) && items.some((item, index) => items.slice(index + 1).some((other) => isWallBackedItem(item) && isWallBackedItem(other) || furnitureRectanglesOverlap(item, other, items)))) {
        return room;
      }
      if (!wallUpdates.size) return { ...room, items };
      const customPlan = {
        ...room.customPlan,
        walls: room.customPlan.walls.map((wall) => wallUpdates.get(wall.id) ?? wall)
      };
      return { ...room, customPlan, items };
    }
    default:
      return room;
  }
}
function isRoomLayout(value) {
  const layoutValid = Boolean(value && (value.memo === void 0 || isRoomMemo(value.memo)) && (Object.hasOwn(plans, value.planKey) || value.planKey === CUSTOM_PLAN_KEY && isFloorPlan(value.customPlan)) && Array.isArray(value.items) && value.items.length <= 200 && new Set(value.items.map((item) => item?.id)).size === value.items.length && value.items.every((item) => item && typeof item.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id) && ([
    "sofa",
    "bed",
    "table",
    "desk",
    "chair",
    "tv",
    "fridge",
    "lamp",
    "rug",
    "carpet",
    "window",
    "frame",
    "plant",
    "tablelamp",
    "washing",
    "tvstand",
    "aircon",
    "vacuum",
    "fan",
    "humidifier",
    "microwave",
    "speaker",
    "books",
    "clock",
    "monitor",
    "laptop",
    "desktop",
    "keyboard",
    "shelf",
    "door",
    "glassdoor",
    "floor",
    "hallfloor",
    "outlet"
  ].includes(item.type) ? !["assetId", "modelUp", "modelFront"].some((key) => Object.hasOwn(item, key)) && item.wallBacked !== true && item.wallId === void 0 : WALL_ITEM_TYPES.includes(item.type) ? item.wallBacked === true && wallItemConsistent(item, value.customPlan) : item.type === "model" && isModelReference(item) && modelDimensionsValid(item)) && typeof item.name === "string" && item.name.length <= 80 && ["w", "d", "h", "x", "z", "rot"].every((key) => Number.isFinite(item[key]) && Math.abs(item[key]) < 1e4) && item.w > 0 && item.d > 0 && item.h > 0 && typeof item.color === "string" && /^#[\da-f]{6}$/i.test(item.color) && (item.mountY === void 0 || Number.isFinite(item.mountY) && item.mountY > 0 && item.mountY < 100) && (item.shelfLevel === void 0 || Number.isInteger(item.shelfLevel) && item.shelfLevel >= -1 && item.shelfLevel <= 20) && (value.planKey !== CUSTOM_PLAN_KEY || isWallBackedItem(item) || (() => {
    const bounded = constrainFurnitureToRoom(item, value.customPlan);
    return bounded && Math.abs(bounded.x - item.x) < 1e-9 && Math.abs(bounded.z - item.z) < 1e-9;
  })())));
  if (!layoutValid) return false;
  return value.items.every((item, index) => value.items.slice(index + 1).every((other) => (
    // 壁家具どうしはT字・コーナーで接してよい。交差は配置時の壁判定が防ぐ。
    isWallBackedItem(item) && isWallBackedItem(other) || !furnitureRectanglesOverlap(item, other, value.items)
  )));
}
function isRoomSnapshot(value) {
  return Boolean(isRoomLayout(value) && !hasImportedFurniture(value) && value.planKey !== CUSTOM_PLAN_KEY && /^[a-zA-Z0-9_-]{32}$/.test(value.id) && Number.isSafeInteger(value.revision) && value.revision >= 0 && Number.isSafeInteger(value.planVersion) && value.planVersion >= 0 && Array.isArray(value.appliedOperationIds) && value.appliedOperationIds.every((id) => typeof id === "string"));
}
export {
  CUSTOM_PLAN_KEY,
  MAX_ROOM_MEMO_LENGTH,
  applyRoomOperation,
  hasImportedFurniture,
  isFloorPlan,
  isRoomLayout,
  isRoomMemo,
  isRoomSnapshot,
  plans
};
