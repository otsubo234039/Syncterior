import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  defaultSurfaces,
  isSurfaceSettings,
  migrateSurfaceSettings,
  roomFloorPreset,
  roomWallPreset,
  surfacePresets,
  withRoomSurface,
} from '../../data/surfaces.js';

test('床と壁のテクスチャプリセットと壁の表示モードだけを有効な設定として受理する', () => {
  assert.equal(isSurfaceSettings(defaultSurfaces), true);
  assert.equal(
    isSurfaceSettings({
      floor: 'oak',
      wall: 'gray',
      wallMode: 'solid',
    }),
    true
  );

  for (const value of [
    null,
    {},
    { floor: 'unknown', wall: 'white', wallMode: 'ghost' },
    { floor: 'wood', wall: 'unknown', wallMode: 'ghost' },
    { floor: 'wood', wall: 'white', wallMode: 'unknown' },
    { floor: 'wood', wall: 'white' },
    { floor: 'wood', wall: 'white', wallMode: 'ghost', extra: true },
  ]) {
    assert.equal(isSurfaceSettings(value), false);
  }
});

test('画像付きの床・壁プリセットは専用画像へ接続する', () => {
  assert.equal(surfacePresets.floor.oak.name, 'ホワイトウッド');
  assert.equal(
    surfacePresets.floor.oak.image,
    '/textures/light-oak-floor.jpg'
  );

  assert.equal(surfacePresets.floor.natural.name, 'ナチュラルウッド');
  assert.equal(
    surfacePresets.floor.natural.image,
    '/textures/natural-wood-floor.jpg'
  );
  assert.equal(surfacePresets.floor.natural.rotation, Math.PI / 2);

  assert.equal(surfacePresets.floor.dark.name, 'ダークウッド');
  assert.equal(
    surfacePresets.floor.dark.image,
    '/textures/dark-wood-floor.png'
  );

  assert.equal(surfacePresets.floor.tatami.name, '畳');
  assert.equal(
    surfacePresets.floor.tatami.image,
    '/textures/tatami-floor.png'
  );

  assert.equal(surfacePresets.floor.whiteTile.name, '白タイル');
  assert.equal(
    surfacePresets.floor.whiteTile.image,
    '/textures/white-tile-floor.jpg'
  );

  assert.equal(surfacePresets.floor.concrete.name, 'コンクリート');
  assert.equal(
    surfacePresets.floor.concrete.image,
    '/textures/concrete-surface.jpg'
  );

  assert.equal(surfacePresets.floor.carpet.name, 'カーペット');
  assert.equal(
    surfacePresets.floor.carpet.image,
    '/textures/beige-carpet-floor.jpg'
  );

  for (const [key, name, image] of [
    ['white', 'ホワイト', '/textures/wall-white.png'],
    ['beige', 'ベージュ', '/textures/wall-beige.png'],
    ['gray', 'グレー', '/textures/wall-gray.png'],
    ['whiteWood', 'ホワイトウッド', '/textures/wall-white-wood.png'],
    ['naturalWood', 'ナチュラルウッド', '/textures/wall-natural-wood.png'],
    ['darkWood', 'ダークウッド', '/textures/wall-dark-wood.png'],
    ['concrete', 'コンクリート', '/textures/concrete-surface.jpg'],
  ]) {
    assert.equal(surfacePresets.wall[key].name, name);
    assert.equal(surfacePresets.wall[key].image, image);
  }

  assert.equal(
    surfacePresets.wall.concrete.image,
    surfacePresets.floor.concrete.image
  );

  assert.deepEqual(
    Object.keys(surfacePresets.wall),
    ['white', 'beige', 'gray', 'whiteWood', 'naturalWood', 'darkWood', 'concrete']
  );
});

test('すべてのプリセットに表示名と色を持つ', () => {
  for (const kind of ['floor', 'wall']) {
    for (const preset of Object.values(surfacePresets[kind])) {
      assert.equal(typeof preset.name, 'string');
      assert.match(preset.color, /^#[0-9a-f]{6}$/i);
    }
  }
});

test('削除した床材と壁紙は後継素材へ移行し、壁の表示モードは半透明を既定にする', () => {
  assert.deepEqual(
    migrateSurfaceSettings({ floor: 'wood', wall: 'white' }),
    { floor: 'natural', wall: 'white', wallMode: 'ghost' }
  );

  assert.deepEqual(
    migrateSurfaceSettings({ floor: 'stone', wall: 'sage' }),
    { floor: 'concrete', wall: 'gray', wallMode: 'ghost' }
  );

  assert.deepEqual(
    migrateSurfaceSettings({
      floor: 'natural',
      wall: 'concrete',
      wallMode: 'hidden',
    }),
    { floor: 'natural', wall: 'concrete', wallMode: 'hidden' }
  );

  assert.deepEqual(
    migrateSurfaceSettings({
      floor: 'natural',
      wall: 'concrete',
      wallMode: 'bogus',
    }),
    { floor: 'natural', wall: 'concrete', wallMode: 'ghost' }
  );
});

test('部屋ごとの設定は床・壁のどちらか、または両方を受理する', () => {
  const base = {
    floor: 'natural',
    wall: 'white',
    wallMode: 'ghost',
  };

  for (const room of [
    { floor: 'oak' },
    { wall: 'gray' },
    { floor: 'oak', wall: 'gray' },
  ]) {
    assert.equal(
      isSurfaceSettings({ ...base, rooms: { a: room } }),
      true
    );
  }

  for (const room of [
    {},
    { wall: 'nope' },
    { floor: 'wood' },
    { wall: 'gray', extra: 1 },
  ]) {
    assert.equal(
      isSurfaceSettings({ ...base, rooms: { a: room } }),
      false
    );
  }
});

test('部屋の壁テクスチャを設定・解除しても床の設定は残る', () => {
  const base = {
    floor: 'natural',
    wall: 'white',
    wallMode: 'ghost',
  };

  const withFloor = withRoomSurface(
    base,
    'a',
    'floor',
    'oak',
    ['a']
  );

  const both = withRoomSurface(
    withFloor,
    'a',
    'wall',
    'gray',
    ['a']
  );

  assert.deepEqual(
    both.rooms,
    { a: { floor: 'oak', wall: 'gray' } }
  );

  assert.equal(roomWallPreset(both, 'a'), 'gray');

  assert.deepEqual(
    withRoomSurface(both, 'a', 'floor', '', ['a']).rooms,
    { a: { wall: 'gray' } }
  );

  assert.equal(
    withRoomSurface(
      withRoomSurface(both, 'a', 'floor', '', ['a']),
      'a',
      'wall',
      '',
      ['a']
    ).rooms,
    undefined
  );

  // 図面に存在しない部屋(roomIds にない)の設定は取り除かれる
  assert.deepEqual(
    withRoomSurface(both, 'b', 'wall', 'beige', ['b']).rooms,
    { b: { wall: 'beige' } }
  );
});

test('部屋ごとの床テクスチャを取得できる', () => {
  const surfaces = {
    ...defaultSurfaces,
    rooms: {
      a: { floor: 'oak' },
      b: { floor: 'dark' },
    },
  };

  assert.equal(roomFloorPreset(surfaces, 'a'), 'oak');
  assert.equal(roomFloorPreset(surfaces, 'b'), 'dark');
  assert.equal(roomFloorPreset(surfaces, 'c'), undefined);
});

test('部屋ごとの壁テクスチャを取得できる', () => {
  const surfaces = {
    ...defaultSurfaces,
    rooms: {
      a: { wall: 'gray' },
      b: { wall: 'beige' },
    },
  };

  assert.equal(roomWallPreset(surfaces, 'a'), 'gray');
  assert.equal(roomWallPreset(surfaces, 'b'), 'beige');
  assert.equal(roomWallPreset(surfaces, 'c'), undefined);
});

test('一方の部屋の設定を変更しても、別の部屋の設定は維持される', () => {
  const base = {
    ...defaultSurfaces,
    rooms: {
      a: { floor: 'oak', wall: 'gray' },
      b: { floor: 'dark', wall: 'beige' },
    },
  };

  const next = withRoomSurface(
    base,
    'a',
    'wall',
    'white',
    ['a', 'b']
  );

  assert.deepEqual(next.rooms, {
    a: { floor: 'oak', wall: 'white' },
    b: { floor: 'dark', wall: 'beige' },
  });

  assert.equal(roomFloorPreset(next, 'a'), 'oak');
  assert.equal(roomWallPreset(next, 'a'), 'white');
  assert.equal(roomFloorPreset(next, 'b'), 'dark');
  assert.equal(roomWallPreset(next, 'b'), 'beige');
});

test('部屋ごとの床テクスチャを変更しても壁の設定は維持される', () => {
  const base = {
    ...defaultSurfaces,
    rooms: {
      a: { floor: 'oak', wall: 'gray' },
    },
  };

  const next = withRoomSurface(
    base,
    'a',
    'floor',
    'dark',
    ['a']
  );

  assert.deepEqual(next.rooms, {
    a: { floor: 'dark', wall: 'gray' },
  });
});

test('部屋ごとの設定変更では元の設定オブジェクトを変更しない', () => {
  const base = {
    ...defaultSurfaces,
    rooms: {
      a: { floor: 'oak', wall: 'gray' },
      b: { floor: 'dark' },
    },
  };

  const original = structuredClone(base);

  const next = withRoomSurface(
    base,
    'a',
    'wall',
    'beige',
    ['a', 'b']
  );

  assert.deepEqual(base, original);
  assert.notEqual(next, base);
  assert.notEqual(next.rooms, base.rooms);
  assert.notEqual(next.rooms.a, base.rooms.a);
});

test('不正な部屋IDを含む設定は有効な設定として受理しない', () => {
  const invalid = withRoomSurface(
    defaultSurfaces,
    'invalid id',
    'wall',
    'gray',
    ['invalid id']
  );

  assert.equal(isSurfaceSettings(invalid), false);
});

test('部屋ごとの設定は最大100部屋まで受理する', () => {
  const base = {
    ...defaultSurfaces,
  };

  const rooms100 = Object.fromEntries(
    Array.from({ length: 100 }, (_, i) => [
      `room-${i}`,
      { wall: 'gray' },
    ])
  );

  const rooms101 = Object.fromEntries(
    Array.from({ length: 101 }, (_, i) => [
      `room-${i}`,
      { wall: 'gray' },
    ])
  );

  assert.equal(
    isSurfaceSettings({ ...base, rooms: rooms100 }),
    true
  );

  assert.equal(
    isSurfaceSettings({ ...base, rooms: rooms101 }),
    false
  );
});

test('全ての組み込み素材にJPEGまたはPNGの画像本体がある', async () => {
  const images = new Set(Object.values(surfacePresets).flatMap(presets => Object.values(presets).map(preset => preset.image).filter(Boolean)));
  for (const image of images) {
    const data = await readFile(new URL(`../../../../../public${image}`, import.meta.url));
    const signatures = [Buffer.from([137,80,78,71,13,10,26,10]), Buffer.from([255,216,255])];
    assert.ok(signatures.some(signature => data.subarray(0,signature.length).equals(signature)), `${image} がJPEG・PNG画像ではない`);
  }
});
