import { CUSTOM_PLAN_KEY, isFloorPlan } from './floor-plan.js';
import { isRoomLayout } from './room-state.js';
import { syncWallItems } from './wall-items.js';

// 同じ図面の編集では家具を移動・削除せず、両モードへ適用できる状態だけを返す。
export function roomForDrawing(room, plan, preserveItems = true) {
  if (!isFloorPlan(plan)) return null;
  const next = { planKey: CUSTOM_PLAN_KEY, customPlan: plan,
    items: preserveItems ? syncWallItems(room.items, plan) : [] };
  return isRoomLayout(next) ? next : null;
}
