import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog, categories } from '../../data/catalog.js';
import { isRoomLayout } from '../room-state.js';
import { furnitureRectanglesOverlap, furnitureSupport, snapFurnitureToSurface } from '../floor-plan-furniture.js';

test('カタログの全アイテムがカテゴリ・寸法・色を持ち、家具レイアウトとして受理される', () => {
  assert.ok(catalog.length > 0);
  const types = new Set();
  for (const entry of catalog) {
    assert.ok(categories.includes(entry.category), `${entry.type} のカテゴリが不正`);
    assert.ok(!types.has(entry.type), `${entry.type} が重複`);
    types.add(entry.type);
    for (const key of ['w', 'd', 'h']) {
      assert.ok(Number.isFinite(entry[key]) && entry[key] > 0, `${entry.type} の ${key} が不正`);
    }
    const { category, ...fields } = entry;
    const layout = { planKey: 'family', items: [{ ...fields, id: 'item-1', x: 0, z: 0, rot: 0 }] };
    if (fields.wallBacked) {
      // 壁家具は図面モードの間取り（customPlan）の壁としてのみ配置できる。
      assert.equal(isRoomLayout(layout), false, `${entry.type} がプリセット間取りで受理された`);
      continue;
    }
    assert.ok(isRoomLayout(layout), `${entry.type} が isRoomLayout を通らない`);
  }
});

test('ラグや壁掛け装飾は家具と重なってもよい', () => {
  const sofa = { id: 'sofa-1', type: 'sofa', name: 'ソファ', w: 1.6, d: .82, h: .78, color: '#7f9b76', x: 0, z: 0, rot: 0 };
  const rug = { id: 'rug-1', type: 'rug', name: 'ラグ', flat: true, w: 1.8, d: 1.2, h: .03, color: '#b7a184', x: 0, z: 0, rot: 0 };
  const hanging = { id: 'window-1', type: 'window', name: '窓', wallMount: true, w: 1.2, d: .08, h: 1.2, color: '#f2f0ea', x: 0, z: 0, rot: 0 };
  assert.equal(furnitureRectanglesOverlap(sofa, rug), false);
  assert.equal(furnitureRectanglesOverlap(sofa, hanging), false);
  assert.ok(isRoomLayout({ planKey: 'studio', items: [sofa, rug, hanging] }));
});

test('卓上家具は天板の上に置け、天板や床の家具とは高さが違うため干渉しない', () => {
  const table = { id: 'table-1', type: 'table', name: 'テーブル', surface: true, w: 1, d: .55, h: .38, color: '#b88b62', x: 0, z: 0, rot: 0 };
  const plant = { id: 'plant-1', type: 'plant', name: '観葉植物', tabletop: true, w: .42, d: .42, h: 1.1, color: '#5d7a4e', x: .2, z: 0, rot: 0 };
  const items = [table, plant];
  assert.equal(furnitureRectanglesOverlap(table, plant, items), false);
  assert.ok(isRoomLayout({ planKey: 'studio', items }));
  const plant2 = { ...plant, id: 'plant-2', x: -.2 };
  assert.equal(furnitureRectanglesOverlap(plant, plant2, items), true);
  assert.equal(isRoomLayout({ planKey: 'studio', items: [table, plant, plant2] }), false);
  const edge = { ...plant, id: 'plant-3', x: .6 };
  assert.equal(furnitureRectanglesOverlap(table, edge, [...items, edge]), true);
});

test('卓上家具は天板の端に重なる位置からでも外形が収まる位置へスナップする', () => {
  const table = { id: 'table-1', type: 'table', name: 'テーブル', surface: true, w: 1, d: .55, h: .38, color: '#b88b62', x: 0, z: 0, rot: 0 };
  const lamp = { id: 'lamp-1', type: 'tablelamp', name: '卓上ランプ', tabletop: true, w: .18, d: .18, h: .42, color: '#d9b380', x: .52, z: 0, rot: 0 };
  const snapped = snapFurnitureToSurface(lamp, [table]);
  assert.ok(snapped);
  assert.ok(Math.abs(snapped.x) <= .41 + 1e-9 && Math.abs(snapped.z) <= .185 + 1e-9);
  assert.equal(furnitureRectanglesOverlap(table, snapped, [table, snapped]), false);
  const far = { ...lamp, x: 2 };
  assert.equal(snapFurnitureToSurface(far, [table]), null);
});

test('棚の段に卓上家具を置け、段ごとの高さで干渉を分ける', () => {
  const shelf = { id: 'shelf-1', type: 'shelf', name: '棚', surface: true, w: .9, d: .35, h: 1.8, color: '#a9825a', x: 0, z: 0, rot: 0 };
  const book = { id: 'book-1', type: 'books', name: '本', tabletop: true, w: .3, d: .24, h: .14, color: '#ffffff', x: 0, z: 0, rot: 0, shelfLevel: 0 };
  const items = [shelf, book];
  const support = furnitureSupport(book, [shelf]);
  assert.equal(support.tierIndex, 0);
  assert.ok(Math.abs(support.h - 1.8 / 5) < 1e-9);
  assert.equal(furnitureRectanglesOverlap(shelf, book, items), false);
  assert.ok(isRoomLayout({ planKey: 'studio', items }));
  const sameTier = { ...book, id: 'book-2', x: .1 };
  assert.equal(furnitureRectanglesOverlap(book, sameTier, [shelf, book, sameTier]), true);
  const upperTier = { ...book, id: 'book-3', shelfLevel: 1 };
  assert.equal(furnitureRectanglesOverlap(book, upperTier, [shelf, book, upperTier]), false);
  const top = { ...book, id: 'book-4', shelfLevel: -1 };
  assert.equal(furnitureSupport(top, [shelf]).h, 1.8);
  const unset = { ...book, id: 'book-5' };
  delete unset.shelfLevel;
  assert.equal(furnitureSupport(unset, [shelf]).tierIndex, 0);
});

test('通常の家具同士は従来どおり重なりを拒否する', () => {
  const sofa = { id: 'sofa-1', type: 'sofa', name: 'ソファ', w: 1.6, d: .82, h: .78, color: '#7f9b76', x: 0, z: 0, rot: 0 };
  const table = { id: 'table-1', type: 'table', name: 'テーブル', w: 1, d: .55, h: .38, color: '#b88b62', x: .5, z: 0, rot: 0 };
  assert.equal(furnitureRectanglesOverlap(sofa, table), true);
  assert.equal(isRoomLayout({ planKey: 'studio', items: [sofa, table] }), false);
});
