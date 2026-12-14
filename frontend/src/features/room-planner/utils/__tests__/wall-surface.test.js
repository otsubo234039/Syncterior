import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomWallPreset } from '../../data/surfaces.js';
import { wallPieces } from '../floor-plan.js';
import { wallSegments } from '../wall-surface.js';

const room = (id, points) => ({ id, name: id.toUpperCase(), points });

const planWith = (rooms, walls) => ({
  w: 6,
  d: 4,
  h: 2.4,
  wallThickness: .12,
  annotations: { dimensions: [], rooms },
  walls,
});

const firstPiece = target => wallPieces(target.walls[0], target)[0];

const segmentsOf = (target, surfaces) =>
  wallSegments(firstPiece(target), target, roomWallPreset, surfaces);

const single = (target, surfaces) => {
  const segments = segmentsOf(target, surfaces);
  assert.equal(segments.length, 1, '壁全体が同じ設定なら1区間');
  return segments[0];
};

const sidesOf = segment => [segment.front, segment.back];

// 6m x 4m。x=3 の縦壁で、左の部屋Aと右の部屋Bに分かれる。
const A = room('a', [
  [0, 0], [3, 0], [3, 4], [0, 4],
]);

const B = room('b', [
  [3, 0], [6, 0], [6, 4], [3, 4],
]);

const partition = planWith(
  [A, B],
  [{ id: 'w1', start: [3, 0], end: [3, 4], openings: [] }]
);

test('壁の表裏が面している部屋の壁テクスチャを返す', () => {
  const segment = single(partition, {
    rooms: {
      a: { wall: 'gray' },
      b: { wall: 'beige' },
    },
  });

  assert.deepEqual(
    new Set(sidesOf(segment)),
    new Set(['gray', 'beige'])
  );
});

test('片方の部屋だけ設定した場合は、その側だけに返す', () => {
  const sides = sidesOf(
    single(partition, {
      rooms: { a: { wall: 'gray' } },
    })
  );

  assert.equal(sides.filter(Boolean).length, 1);
  assert.ok(sides.includes('gray'));
});

test('部屋の壁設定がなければ全体で1区間・設定なしを返す', () => {
  assert.deepEqual(
    sidesOf(single(partition, {})),
    [undefined, undefined]
  );

  assert.deepEqual(
    sidesOf(single(partition, {
      rooms: { a: { floor: 'oak' } },
    })),
    [undefined, undefined]
  );
});

test('外壁は部屋の内側に面した1面だけが設定を受ける', () => {
  const outer = planWith(
    [A, B],
    [{ id: 'w2', start: [0, 0], end: [3, 0], openings: [] }]
  );

  const sides = sidesOf(
    single(outer, {
      rooms: { a: { wall: 'gray' } },
    })
  );

  assert.equal(sides.filter(Boolean).length, 1);
});

test('部屋の輪郭が壁から離れていても、近い側の部屋の設定を使う', () => {
  const inset = planWith(
    [
      room('a', [
        [0, 0], [2.7, 0], [2.7, 4], [0, 4],
      ]),
      room('b', [
        [3.3, 0], [6, 0], [6, 4], [3.3, 4],
      ]),
    ],
    partition.walls
  );

  const segment = single(inset, {
    rooms: {
      a: { wall: 'gray' },
      b: { wall: 'beige' },
    },
  });

  assert.deepEqual(
    new Set(sidesOf(segment)),
    new Set(['gray', 'beige'])
  );
});

test('輪郭が遠すぎる部屋には設定しない', () => {
  const far = planWith(
    [
      room('a', [
        [0, 0], [1.8, 0], [1.8, 4], [0, 4],
      ]),
    ],
    partition.walls
  );

  assert.deepEqual(
    sidesOf(single(far, {
      rooms: { a: { wall: 'gray' } },
    })),
    [undefined, undefined]
  );
});

// 北の外壁(x=0〜6)。左半分は部屋A、右半分は部屋Bに面する。
const north = planWith(
  [A, B],
  [{ id: 'n', start: [0, 0], end: [6, 0], openings: [] }]
);

test('設定した部屋に面する範囲だけを区間にし、隣の部屋の範囲へ広げない', () => {
  const segments = segmentsOf(north, {
    rooms: { a: { wall: 'gray' } },
  });

  assert.equal(segments.length, 2);
  assert.equal(segments[0].front, 'gray');
  assert.equal(segments[1].front, undefined);

  assert.equal(segments[0].from, 0);
  assert.ok(Math.abs(segments[0].to - 3) < 0.11);
  assert.ok(Math.abs(segments[1].to - 6) < 1e-9);
});

test('両方の部屋を設定すると、境目で別のテクスチャに分かれる', () => {
  const segments = segmentsOf(north, {
    rooms: {
      a: { wall: 'gray' },
      b: { wall: 'beige' },
    },
  });

  assert.deepEqual(
    segments.map(segment => segment.front),
    ['gray', 'beige']
  );
});

test('区間は壁パーツの全長を隙間なく覆う', () => {
  const segments = segmentsOf(north, {
    rooms: { a: { wall: 'gray' } },
  });

  assert.equal(segments[0].from, 0);

  for (let i = 1; i < segments.length; i++) {
    assert.ok(
      Math.abs(segments[i].from - segments[i - 1].to) < 1e-9
    );
  }

  assert.ok(
    Math.abs(
      segments.at(-1).to - firstPiece(north).size[0]
    ) < 1e-9
  );
});

test('部屋の輪郭の小さな隙間は同じ設定の壁として埋める', () => {
  const gap = planWith(
    [
      room('a', [
        [0, 0], [1.4, 0], [1.4, 4], [0, 4],
      ]),
      room('a2', [
        [1.6, 0], [3, 0], [3, 4], [1.6, 4],
      ]),
    ],
    north.walls
  );

  const segments = segmentsOf(gap, {
    rooms: {
      a: { wall: 'gray' },
      a2: { wall: 'gray' },
    },
  });

  assert.deepEqual(
    segments.map(segment => segment.front),
    ['gray', undefined]
  );
});