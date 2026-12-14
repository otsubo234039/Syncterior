import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OUTLET_REACH, isPoweredItem, outletDistance, outletReachExceeded } from '../outlet-reach.js';
import { catalog } from '../../data/catalog.js';

const outlet = (x, z) => ({ ...catalog.find(entry => entry.type === 'outlet'), id: 'outlet-1', x, z, rot: 0 });
const powered = (type, x, z) => ({ ...catalog.find(entry => entry.type === type), id: `${type}-1`, x, z, rot: 0 });
const plain = (x, z) => ({ ...catalog.find(entry => entry.type === 'sofa'), id: 'sofa-1', x, z, rot: 0 });

test('電源が必要な家具だけが対象になり、掃除機やノートPCは対象外', () => {
  for (const type of ['tv', 'fridge', 'washing', 'fan', 'humidifier', 'microwave', 'speaker', 'monitor', 'desktop', 'lamp', 'tablelamp']) {
    assert.equal(isPoweredItem({ type }), true, type);
  }
  for (const type of ['vacuum', 'laptop', 'keyboard', 'sofa', 'outlet', 'aircon']) {
    assert.equal(isPoweredItem({ type }), false, type);
  }
});

test('コンセントまでの距離は足元の隙間で測り、接していれば0になる', () => {
  const near = outletDistance(powered('tv', 1, 0), outlet(0, 0));
  const far = outletDistance(powered('tv', 1 + OUTLET_REACH + 1, 0), outlet(0, 0));
  assert.ok(near > 0 && near < 1);
  assert.ok(far > OUTLET_REACH);
  assert.equal(outletDistance(powered('tv', .2, 0), outlet(0, 0)), 0);
});

test('電源家具がコンセントの届く範囲外かを判定し、他の家具は対象外', () => {
  const items = [outlet(0, 0)];
  assert.equal(outletReachExceeded(powered('tv', OUTLET_REACH, 0), items), false);
  assert.equal(outletReachExceeded(powered('tv', OUTLET_REACH + 1.5, 0), items), true);
  assert.equal(outletReachExceeded(plain(10, 10), items), false);
  // コンセントが無い部屋でも範囲外とみなす。
  assert.equal(outletReachExceeded(powered('tv', 0, 0), [plain(0, 0)]), true);
});
