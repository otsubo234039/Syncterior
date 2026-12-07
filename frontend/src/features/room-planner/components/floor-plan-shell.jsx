import React, { useEffect, useMemo } from 'react';
import { Shape, ShapeGeometry, DoubleSide } from 'three';
import { Edges } from '@react-three/drei';
import { wallLength, wallPieces } from '../utils/floor-plan';
import { floorPlanTextureRepeat, normalizeFloorPlanUv } from '../utils/floor-plan-texture';
import { SurfaceMaterial } from './surface-material';

function Floor({ floor, plan, surfaces }) {
  const geometry = useMemo(() => {
    const value = new Shape();
    floor.points.forEach(([x, z], i) => value[i ? 'lineTo' : 'moveTo'](x - plan.w / 2, plan.d / 2 - z));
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
  }, [floor, plan.w, plan.d]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.015, 0]} receiveShadow>
    <primitive object={geometry} attach="geometry" /><SurfaceMaterial kind="floor" preset={floor.kind === 'balcony' ? 'stone' : surfaces.floor} repeat={floorPlanTextureRepeat(plan)} side={DoubleSide} />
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

export function FloorPlanShell({ plan, surfaces }) {
  const wallMode = surfaces.wallMode ?? 'ghost';
  const ghost = wallMode === 'ghost';
  return <group>
    {plan.floors.map(floor => <Floor key={floor.id} floor={floor} plan={plan} surfaces={surfaces} />)}
    {wallMode !== 'hidden' && plan.walls.flatMap(wall => wallPieces(wall, plan).map((piece, i) => <mesh key={`${wall.id}-${i}`} position={piece.position} rotation={[0, piece.rotation, 0]} castShadow receiveShadow>
      <boxGeometry args={piece.size} /><SurfaceMaterial kind="wall" preset={surfaces.wall} repeat={[Math.max(piece.size[0], piece.size[2]) / 1, piece.size[1] / 1.5]} roughness={.92} transparent={ghost} opacity={ghost ? .78 : 1} />{wallMode === 'solid' && <Edges threshold={20} color="#64796f" />}
    </mesh>))}
    {wallMode === 'hidden' && plan.walls.map(wall => <WallMarker key={wall.id} wall={wall} plan={plan} />)}
  </group>;
}
