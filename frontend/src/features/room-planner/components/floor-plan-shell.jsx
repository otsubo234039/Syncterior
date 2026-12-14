import React, { useEffect, useMemo } from 'react';
import { Shape, ShapeGeometry, DoubleSide } from 'three';
import { Edges } from '@react-three/drei';
import { wallLength, wallPieces } from '../utils/floor-plan';
import { floorPlanTextureRepeat, normalizeFloorPlanUv } from '../utils/floor-plan-texture';
import { wallSegments } from '../utils/wall-surface';
import { roomFloorPreset, roomWallPreset } from '../data/surfaces';
import { SurfaceMaterial } from './surface-material';

// 多角形から床用のジオメトリを作る。UVは間取り全体に対して正規化し、床と部屋ごとの床で柄をそろえる。
function polygonGeometry(points, plan) {
  const value = new Shape();
  points.forEach(([x, z], i) => value[i ? 'lineTo' : 'moveTo'](x - plan.w / 2, plan.d / 2 - z));
  value.closePath();
  const next = new ShapeGeometry(value);
  const uv = next.attributes.uv;
  const position = next.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const [u, v] = normalizeFloorPlanUv(position.getX(i), position.getY(i), plan);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return next;
}

function Floor({ floor, plan, surfaces }) {
  const geometry = useMemo(() => polygonGeometry(floor.points, plan), [floor, plan.w, plan.d]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.015, 0]} receiveShadow>
    <primitive object={geometry} attach="geometry" /><SurfaceMaterial kind="floor" preset={floor.kind === 'balcony' ? 'stone' : surfaces.floor} repeat={floorPlanTextureRepeat(plan)} side={DoubleSide} />
  </mesh>;
}

// 名前を付けた部屋の範囲だけ、床の少し上に別の床材を重ねる。部屋が重なる場合は後ろの部屋を上に描く。
function RoomFloor({ room, preset, plan, order }) {
  const geometry = useMemo(() => polygonGeometry(room.points, plan), [room, plan.w, plan.d]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.012 + Math.min(order, 20) * .0002, 0]} receiveShadow>
    <primitive object={geometry} attach="geometry" /><SurfaceMaterial kind="floor" preset={preset} repeat={floorPlanTextureRepeat(plan)} side={DoubleSide} />
  </mesh>;
}

// 壁を透明にしたとき、床の上に壁の中心線へ沿った細い帯で位置を示す。
function WallMarker({ wall, plan }) {
  const length = wallLength(wall);
  const dx = (wall.end[0] - wall.start[0]) / length;
  const dz = (wall.end[1] - wall.start[1]) / length;
  return <mesh position={[(wall.start[0] + wall.end[0]) / 2 - plan.w / 2, -.01, (wall.start[1] + wall.end[1]) / 2 - plan.d / 2]} rotation={[0, -Math.atan2(dz, dx), 0]}>
    <boxGeometry args={[length, .01, Math.max(plan.wallThickness * (wall.thicknessRatio ?? 1), .08)]} />
    <meshBasicMaterial color="#6d7d74" />
  </mesh>;
}

// 壁の1パーツ。面している部屋が変わる位置で区間に分け、部屋に壁テクスチャがある側の面だけに貼る。
// BoxGeometry のマテリアル順: +x, -x, +y, -y, +z(表), -z(裏)
function WallPiece({ piece, plan, surfaces, wallMode }) {
  const ghost = wallMode === 'ghost';
  const length = piece.size[0];
  const dx = Math.cos(piece.rotation), dz = -Math.sin(piece.rotation); // 壁の長さ方向
  const segments = wallSegments(piece, plan, roomWallPreset, surfaces);
  return <>{segments.map(({ from, to, front, back }) => {
    const size = [to - from, piece.size[1], piece.size[2]];
    const shift = (from + to) / 2 - length / 2;
    const position = [piece.position[0] + dx * shift, piece.position[1], piece.position[2] + dz * shift];
    const repeat = [Math.max(size[0], size[2]) / 1, size[1] / 1.5];
    const material = (preset, attach) => <SurfaceMaterial key={attach ?? 'single'} attach={attach} kind="wall" preset={preset}
      repeat={repeat} roughness={.92} transparent={ghost} opacity={ghost ? .78 : 1} />;
    return <mesh key={from} position={position} rotation={[0, piece.rotation, 0]} castShadow receiveShadow>
      <boxGeometry args={size} />
      {front || back
        ? [
        front ?? back ?? surfaces.wall, // +x面
        front ?? back ?? surfaces.wall, // -x面
        surfaces.wall,                  // +y面（上面）
        front ?? back ?? surfaces.wall, // -y面（下面）
        front ?? surfaces.wall,         // +z面（表）
        back ?? surfaces.wall,          // -z面（裏）
      ].map((preset, i) => material(preset, `material-${i}`))
        : material(surfaces.wall)}
      {wallMode === 'solid' && <Edges threshold={20} color="#64796f" />}
    </mesh>;
  })}</>;
}

export function FloorPlanShell({ plan, surfaces }) {
  const wallMode = surfaces.wallMode ?? 'ghost';
  return <group>
    {plan.floors.map(floor => <Floor key={floor.id} floor={floor} plan={plan} surfaces={surfaces} />)}
    {(plan.annotations?.rooms ?? []).map((room, order) => {
      const preset = roomFloorPreset(surfaces, room.id);
      return preset ? <RoomFloor key={room.id} room={room} preset={preset} plan={plan} order={order} /> : null;
    })}
    {wallMode !== 'hidden' && plan.walls.flatMap(wall => wallPieces(wall, plan).map((piece, i) =>
      <WallPiece key={`${wall.id}-${i}`} piece={piece} plan={plan} surfaces={surfaces} wallMode={wallMode} />))}
    {wallMode === 'hidden' && plan.walls.map(wall => <WallMarker key={wall.id} wall={wall} plan={plan} />)}
  </group>;
}