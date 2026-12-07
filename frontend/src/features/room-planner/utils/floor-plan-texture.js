export function normalizeFloorPlanUv(x, y, plan) {
  return [
    (x + plan.w / 2) / plan.w,
    (y + plan.d / 2) / plan.d,
  ];
}

export function floorPlanTextureRepeat(plan) {
  return [plan.w / 1.5, plan.d / 1.5];
}
