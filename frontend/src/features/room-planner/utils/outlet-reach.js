// 電源が必要な家具について、コンセントのコードが届く範囲かを判定する。
// 配置自体は制限せず、届かない場合に注意を表示するためだけに使う。
// 掃除機のように使う場所へ運んでから差す家電、バッテリー駆動の機器は対象外。
export const OUTLET_REACH = 1.5;
const POWERED_TYPES = new Set(['tv', 'fridge', 'lamp', 'tablelamp', 'washing',
  'fan', 'humidifier', 'microwave', 'speaker', 'monitor', 'desktop']);
export const isPoweredItem = item => POWERED_TYPES.has(item?.type);

// 回転を含むXZ外形の軸平行境界。rot は90度単位なので外形と一致する。
const footprintBounds = item => {
  const cos = Math.abs(Math.cos(item.rot));
  const sin = Math.abs(Math.sin(item.rot));
  const halfWidth = (item.w * cos + item.d * sin) / 2;
  const halfDepth = (item.w * sin + item.d * cos) / 2;
  return { minX: item.x - halfWidth, maxX: item.x + halfWidth,
    minZ: item.z - halfDepth, maxZ: item.z + halfDepth };
};

// 家具の足元からコンセントの足元までのXZ距離（接していれば0）。
export function outletDistance(item, outlet) {
  const a = footprintBounds(item);
  const b = footprintBounds(outlet);
  return Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX),
    Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ));
}

// 電源家具がコンセントの届く範囲外か。コンセントが1つも無い部屋でも範囲外とみなす。
export function outletReachExceeded(item, items = []) {
  if (!isPoweredItem(item)) return false;
  const outlets = items.filter(entry => entry.type === 'outlet');
  return !outlets.length || !outlets.some(outlet => outletDistance(item, outlet) <= OUTLET_REACH);
}
