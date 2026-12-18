// 図面の上方向（-Z）から時計回りの角度。未設定と0°は区別する。
export const isNorthDirection = value => Number.isFinite(value) && value >= 0 && value < 360;
export const normalizeBearing = value => ((value % 360) + 360) % 360;

export function bearingFromPoint(x, y) {
  if (![x, y].every(Number.isFinite) || Math.hypot(x, y) < 3) return null;
  return normalizeBearing(Math.round(Math.atan2(x, -y) * 180 / Math.PI));
}

export function relativeNorth(north, heading) {
  return isNorthDirection(north) && Number.isFinite(heading) ? normalizeBearing(north - heading) : null;
}
