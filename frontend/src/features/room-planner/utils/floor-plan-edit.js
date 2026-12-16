import { isFloorPlan, wallLength } from './floor-plan.js';

export function distanceAlongWall(wall, point) {
  if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) return NaN;
  const length = wallLength(wall);
  return ((point[0] - wall.start[0]) * (wall.end[0] - wall.start[0])
    + (point[1] - wall.start[1]) * (wall.end[1] - wall.start[1])) / length;
}

// 編集結果だけを検証し、不正な中間状態を保存モデルへ流さない。
export function editFloorPlan(plan, action) {
  if (!isFloorPlan(plan) || !action || typeof action !== 'object') return null;
  let next = plan;
  const wall = plan.walls.find(value => value.id === action.wallId);
  const floor = plan.floors.find(value => value.id === action.floorId);
  const replaceWall = value => ({ ...plan, walls: plan.walls.map(w => w === wall ? value : w) });
  const replaceFloor = value => ({ ...plan, floors: plan.floors.map(f => f === floor ? value : f) });
  const annotations = plan.annotations ?? { rooms: [], dimensions: [] };
  const annotationKind = ['rooms', 'dimensions'].includes(action.kind) ? action.kind : null;
  const annotation = annotationKind && annotations[annotationKind].find(value => value.id === action.annotationId);
  const replaceAnnotation = value => ({ ...plan, annotations: { ...annotations,
    [annotationKind]: annotations[annotationKind].map(entry => entry === annotation ? value : entry) } });
  switch (action.type) {
    case 'add-room-annotation':
      next = { ...plan, annotations: { ...annotations, rooms: [...annotations.rooms,
        { id: action.id, name: action.name, points: action.points }] } };
      break;
    case 'add-dimension':
      next = { ...plan, annotations: { ...annotations, dimensions: [...annotations.dimensions,
        { id: action.id, start: action.start, end: action.end }] } };
      break;
    case 'rename-room':
      if (!annotation || annotationKind !== 'rooms') return null;
      next = replaceAnnotation({ ...annotation, name: action.name });
      break;
    case 'move-annotation-point':
      if (!annotation) return null;
      if (annotationKind === 'rooms') {
        if (!Number.isInteger(action.index) || action.index < 0 || action.index >= annotation.points.length) return null;
        next = replaceAnnotation({ ...annotation, points: annotation.points.map((p, index) => index === action.index ? action.point : p) });
      } else {
        if (!['start', 'end'].includes(action.side)) return null;
        next = replaceAnnotation({ ...annotation, [action.side]: action.point });
      }
      break;
    case 'remove-annotation':
      if (!annotation) return null;
      next = { ...plan, annotations: { ...annotations, [annotationKind]: annotations[annotationKind].filter(entry => entry !== annotation) } };
      break;
    case 'update-metadata':
      next = { ...plan, name: action.name, h: action.height };
      break;
    case 'add-wall':
      next = { ...plan, walls: [...plan.walls, { id: action.id, start: action.start, end: action.end, openings: [] }] };
      break;
    case 'move-wall-point':
      if (!wall || !['start', 'end'].includes(action.side)) return null;
      next = replaceWall({ ...wall, [action.side]: action.point });
      break;
    case 'move-wall': {
      if (!wall || !Array.isArray(action.delta) || action.delta.length !== 2 || !action.delta.every(Number.isFinite)) return null;
      // 両端に同じ移動量を適用し、図面の端でも壁の長さ・向きを維持する。
      const delta = action.delta.map((value, axis) => Math.max(-Math.min(wall.start[axis], wall.end[axis]),
        Math.min((axis === 0 ? plan.w : plan.d) - Math.max(wall.start[axis], wall.end[axis]), value)));
      const translate = point => point.map((value, axis) => value + delta[axis]);
      next = replaceWall({ ...wall, start: translate(wall.start), end: translate(wall.end) });
      break;
    }
    case 'remove-wall':
      if (!wall) return null;
      next = { ...plan, walls: plan.walls.filter(w => w !== wall) };
      break;
    case 'move-floor-point':
    case 'insert-floor-point':
    case 'remove-floor-point': {
      if (!floor || !Number.isInteger(action.index) || action.index < 0 || action.index >= floor.points.length) return null;
      const points = [...floor.points];
      if (action.type === 'move-floor-point') points[action.index] = action.point;
      if (action.type === 'insert-floor-point') {
        const a = points[action.index], b = points[(action.index + 1) % points.length];
        points.splice(action.index + 1, 0, a.map((value, axis) => (value + b[axis]) / 2));
      }
      if (action.type === 'remove-floor-point') points.splice(action.index, 1);
      next = replaceFloor({ ...floor, points });
      break;
    }
    case 'add-opening': {
      if (!wall || !['door', 'window', 'entrance', 'glassdoor'].includes(action.kind)) return null;
      const a = distanceAlongWall(wall, action.start), b = distanceAlongWall(wall, action.end);
      const floorDoor = ['door', 'entrance', 'glassdoor'].includes(action.kind);
      const bottom = floorDoor ? 0 : Math.min(1, plan.h / 2);
      const opening = { id: action.id, kind: action.kind, offset: Math.min(a, b), width: Math.abs(b - a), bottom,
        height: Math.min(floorDoor ? 2 : 1, plan.h - bottom) };
      next = replaceWall({ ...wall, openings: [...wall.openings, opening] });
      break;
    }
    case 'update-opening': {
      if (!wall) return null;
      const opening = wall.openings.find(o => o.id === action.openingId);
      if (!opening) return null;
      const patch = {};
      for (const key of ['offset', 'width', 'bottom', 'height']) {
        if (action[key] === undefined) continue;
        if (!Number.isFinite(action[key])) return null;
        patch[key] = action[key];
      }
      if (action.open !== undefined) {
        if (typeof action.open !== 'boolean') return null;
        patch.open = action.open;
      }
      if (action.color !== undefined) {
        if (typeof action.color !== 'string') return null;
        patch.color = action.color;
      }
      if (!Object.keys(patch).length) return null;
      next = replaceWall({ ...wall, openings: wall.openings.map(o => o === opening ? { ...o, ...patch } : o) });
      break;
    }
    case 'move-opening-point': {
      if (!wall || !['start', 'end'].includes(action.side)) return null;
      const opening = wall.openings.find(o => o.id === action.openingId);
      if (!opening) return null;
      const at = distanceAlongWall(wall, action.point);
      const from = action.side === 'start' ? at : opening.offset;
      const to = action.side === 'end' ? at : opening.offset + opening.width;
      next = replaceWall({ ...wall, openings: wall.openings.map(o => o === opening ? { ...o, offset: from, width: to - from } : o) });
      break;
    }
    case 'move-opening': {
      // 開口を別の壁へ移す。開口の種類・幅・高さ・開閉・色は保ち、壁に沿った位置だけを変える。
      const source = plan.walls.find(value => value.id === action.wallId);
      const targetWall = plan.walls.find(value => value.id === action.targetWallId);
      const opening = source?.openings.find(value => value.id === action.openingId);
      if (!opening || !targetWall || !Number.isFinite(action.offset)) return null;
      const moved = { ...opening, offset: action.offset };
      next = { ...plan, walls: plan.walls.map(value => {
        if (value.id === source.id) return { ...value, openings: value.openings.filter(entry => entry.id !== opening.id) };
        if (value.id === targetWall.id) return { ...value, openings: [...value.openings, moved] };
        return value;
      }) };
      break;
    }
    case 'remove-opening':
      if (!wall || !wall.openings.some(o => o.id === action.openingId)) return null;
      next = replaceWall({ ...wall, openings: wall.openings.filter(o => o.id !== action.openingId) });
      break;
    default: return null;
  }
  if (!isFloorPlan(next)) return null;
  return JSON.stringify(next) === JSON.stringify(plan) ? plan : next;
}
