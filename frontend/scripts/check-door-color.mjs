import { catalog } from '../src/features/room-planner/data/catalog.js';
import { openingFurnitureItems } from '../src/features/room-planner/utils/opening-items.js';

const plan = {
  version: 1, name: 'test', w: 8, d: 6, h: 2.5, wallThickness: .12,
  floors: [{ id: 'floor', kind: 'room', points: [[0,0],[8,0],[8,6],[0,6]] }],
  walls: [
    { id: 'w1', start: [0.5,3], end: [7.5,3], thicknessRatio: 1, openings: [
      { id: 'door1', kind: 'door', offset: 1, width: 2, bottom: 0, height: 2 },
    ]},
  ],
};

const items = openingFurnitureItems(plan);
const door = items.find(i => i.type === 'door');
console.log('Opening door color:', door?.color);
console.log('Catalog door color:', catalog.find(e => e.type === 'door')?.color);
