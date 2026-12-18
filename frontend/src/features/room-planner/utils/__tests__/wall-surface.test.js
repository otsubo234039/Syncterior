import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomWallPreset } from '../../data/surfaces.js';
import { wallPieces } from '../floor-plan.js';
import { wallSegments } from '../wall-surface.js';
import { reportedWallSurfacePlan } from './helpers/wall-surface-plan.js';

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

test('同じ壁紙でも別室の輪郭間の隙間を塗り広げない', () => {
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
    ['gray', undefined, 'gray', undefined]
  );
});

test('提供図面の対象室に設定しても境界壁を越えた別の壁へ適用しない', () => {
  const plan = structuredClone(reportedWallSurfacePlan), before = structuredClone(plan);
  const surfaces = { rooms: { 'target-room': { wall: 'darkWood' } } };
  assert.deepEqual(segmentsOf(plan, surfaces), [{ from: 0, to: firstPiece(plan).size[0], front: undefined, back: undefined }]);
  const boundary = wallPieces(plan.walls[1], plan).flatMap(piece => wallSegments(piece, plan, roomWallPreset, surfaces));
  assert.ok(boundary.some(part => part.front === 'darkWood'));
  assert.ok(boundary.every(part => part.back === undefined));
  assert.deepEqual(plan, before);
});

test('未設定の狭い部屋を飛び越さず、重なる部屋では後の未設定も優先する', () => {
  const plan = planWith([room('hall', [[0,.08],[6,.08],[6,.09],[0,.09]]),
    room('far', [[0,.2],[6,.2],[6,4],[0,4]])], north.walls);
  const surfaces = { rooms: { far: { wall: 'darkWood' } } };
  assert.deepEqual(sidesOf(single(plan, surfaces)), [undefined, undefined]);
  const overlap = planWith([A, { ...A, id: 'later' }], north.walls);
  assert.deepEqual(sidesOf(single(overlap, { rooms: { a: { wall: 'gray' } } })), [undefined, undefined]);
});

for (const kind of ['door', 'window']) {
  test(`${kind === 'door' ? '扉' : '窓'}があっても別の壁の境界を越えて部屋を探さない`, () => {
    const plan = planWith([room('far', [[0,1],[6,1],[6,4],[0,4]])], [north.walls[0],
      { id: 'blocker', start: [0,.8], end: [6,.8], openings: [{ id: 'opening', kind, offset: 1, width: 4,
        bottom: kind === 'door' ? 0 : .8, height: kind === 'door' ? 2 : 1 }] }]);
    assert.deepEqual(sidesOf(single(plan, { rooms: { far: { wall: 'gray' } } })), [undefined, undefined]);
  });
}

test('重複・逆向き・壁厚内で位置と角度が少しずれた同じ壁は自己遮蔽にしない', () => {
  const plan = planWith([A], [north.walls[0], { ...north.walls[0], id: 'reversed', start: [6,0], end: [0,0] },
    { id: 'shifted', start: [0,.02], end: [6,.04], openings: [] }]);
  const parts = segmentsOf(plan, { rooms: { a: { wall: 'gray' } } });
  assert.equal(parts[0].front, 'gray'); assert.equal(parts[0].back, undefined);
});

test('斜めの二室を表裏で分け、別の斜め壁を越えない', () => {
  const wall = { id: 'diagonal', start: [1.5,.5], end: [4.5,3.5], openings: [] };
  const plan = planWith([room('a', [[0,0],[1,0],[5,4],[0,4]]), room('b', [[1,0],[6,0],[6,4],[5,4]])], [wall]);
  assert.deepEqual(new Set(sidesOf(single(plan, { rooms: { a: { wall: 'gray' }, b: { wall: 'beige' } } }))), new Set(['gray', 'beige']));
  const blocked = planWith([room('far', [[0,1],[4,1],[6,3],[6,4],[0,4]])], [north.walls[0],
    { id: 'oblique', start: [0,.4], end: [6,1], openings: [] }]);
  assert.deepEqual(sidesOf(single(blocked, { rooms: { far: { wall: 'gray' } } })), [undefined, undefined]);
});

test('T字の壁は分岐点以外の隣室の設定を消さず、両側の適用を混ぜない', () => {
  const plan = planWith([A, B], [north.walls[0], partition.walls[0]]);
  const parts = segmentsOf(plan, { rooms: { a: { wall: 'gray' }, b: { wall: 'beige' } } });
  assert.equal(parts[0].front, 'gray'); assert.equal(parts.at(-1).front, 'beige');
  assert.ok(parts.every(part => part.back === undefined));
});

test('設定済みの両室の間にある未設定室へ補完しない', () => {
  const plan = planWith([room('a', [[0,0],[2.9,0],[2.9,4],[0,4]]),
    room('hall', [[2.9,0],[3.1,0],[3.1,4],[2.9,4]]), room('b', [[3.1,0],[6,0],[6,4],[3.1,4]])], north.walls);
  assert.deepEqual(segmentsOf(plan, { rooms: { a: { wall: 'gray' }, b: { wall: 'gray' } } }).map(part => part.front), ['gray', undefined, 'gray']);
});

test('壁表面から1mの許容境界と厚い壁でも探索範囲を広げすぎない', () => {
  const surfaces = { rooms: { far: { wall: 'gray' } } };
  for (const thickness of [.12, .8]) {
    const start = thickness / 2 + 1;
    const near = { ...planWith([room('far', [[0,start],[6,start],[6,4],[0,4]])], north.walls), wallThickness: thickness };
    assert.equal(single(near, surfaces).front, 'gray');
    const far = { ...near, annotations: { dimensions: [], rooms: [room('far', [[0,start+.001],[6,start+.001],[6,4],[0,4]])] } };
    assert.deepEqual(sidesOf(single(far, surfaces)), [undefined, undefined]);
  }
});


test('斜め壁の端で部屋の輪郭外へ出る面には壁紙を割り当てない', () => {
  const wall = { id: 'diagonal-edge', start: [1,0], end: [5,4], openings: [] };
  const plan = planWith([room('a', [[0,0],[1,0],[5,4],[0,4]]), room('b', [[1,0],[6,0],[6,4],[5,4]])], [wall]);
  const segments = segmentsOf(plan, { rooms: { a: { wall: 'gray' }, b: { wall: 'beige' } } });
  assert.deepEqual(sidesOf(segments[0]), ['gray', undefined]);
  assert.ok(segments.some(segment => segment.front === 'gray' && segment.back === 'beige'));
  assert.deepEqual(sidesOf(segments.at(-1)), [undefined, 'beige']);
});
