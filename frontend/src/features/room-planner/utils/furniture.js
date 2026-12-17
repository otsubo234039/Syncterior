import { plans } from '../data/plans.js';
import { catalog } from '../data/catalog.js';
export const uid = () => Math.random().toString(36).slice(2, 9);
// カテゴリはサイドバーの絞り込み専用で、配置データには含めない。
const withoutCategory = ({ category, ...item }) => item;
// 壁掛けアイテムの取付高さ（中心のY座標）。未指定時は種別ごとの既定値。
export const mountHeight = item => item.mountY ?? (item.type === 'frame' ? 1.55 : .75 + item.h / 2);
// カタログの追加・並び替えで初期配置がずれないよう、種別で引く。
const byType = type => catalog.find(entry => entry.type === type);
export function initialFurniture(planKey) {
  const p = plans[planKey],
    x = p.w / 2,
    z = p.d / 2,
    bed = byType('bed');
  return [{
    ...withoutCategory(byType('sofa')),
    id: uid(),
    x: -.7,
    z: -.5,
    rot: 0
  }, {
    ...withoutCategory(byType('table')),
    id: uid(),
    x: -.65,
    z: .55,
    rot: 0
  }, {
    ...withoutCategory(bed),
    id: uid(),
    x: x * .48,
    // 外周壁の内側へ収め、同じ形状の図面へ変換しても干渉させない。
    z: Math.max(-z + bed.d / 2 + .05, -z * .52),
    rot: 0
  }, {
    ...withoutCategory(byType('tvstand')),
    id: uid(),
    x: -.75,
    z: -z + 0.28,
    rot: 0
  }];
}
