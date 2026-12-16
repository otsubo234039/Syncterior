// 家具が扉を通れるかどうかを判定する。
// 扉のサイズは設置済みの扉から算出する。対象は図面の開口から導出した扉・
// 玄関扉と、カタログから追加した扉・ガラス引き戸。
// 家具は運ぶときに向きを変えられるため、水平方向の小さい辺が扉の幅以下で、
// 高さが扉の高さ以下なら通れるとみなす。

const PASSAGE_TYPES = ['door', 'glassdoor'];

// 通行判定に使う扉を集める。玄関扉を先頭に並べ、
// 家具がまず玄関から部屋へ入れるかを優先して判定する。
export function passageDoors(items) {
  return (items ?? [])
    .filter(item => PASSAGE_TYPES.includes(item.type))
    .sort((a, b) => Number(b.entrance === true) - Number(a.entrance === true));
}

export function canPassThroughDoor(item, door) {
  if (!item || !door || !PASSAGE_TYPES.includes(door.type)) return true;
  return Math.min(item.w, item.d) <= door.w && item.h <= door.h;
}

// 玄関扉から順に判定し、最初に通れない扉を返す。
export function findBlockingDoor(item, doors) {
  if (!item || !doors?.length) return null;
  for (const door of doors) {
    if (!canPassThroughDoor(item, door)) return door;
  }
  return null;
}
