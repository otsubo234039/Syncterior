import React from 'react';
import { useFurnitureDrag } from '../hooks/use-furniture-drag';
import { ImportedFurnitureModel } from './imported-furniture-model';
import { mountHeight } from '../utils/furniture';
import { isWallBackedItem } from '../utils/wall-items';
export function Furniture({
  item,
  selected,
  onSelect,
  onMove,
  editable = true
}) {
  const drag = useFurnitureDrag(editable);
  // 壁家具の見た目はcustomPlanの壁（FloorPlanShell）が描くため、ここでは当たり判定と選択枠だけを置く。
  if (isWallBackedItem(item)) {
    return <group position={[item.x, 0, item.z]} rotation={[0, item.rot, 0]} onClick={e => {
      e.stopPropagation();
      onSelect(item.id);
    }} onPointerDown={event => {
      if (editable && drag.begin(event, item)) onSelect(item.id);
    }} onPointerUp={drag.end} onPointerCancel={drag.end} onLostPointerCapture={drag.end} onPointerMove={event => {
      drag.move(event, (x, z) => onMove(item.id, x, z));
    }}>
    <mesh position={[0, item.h / 2, 0]}>
      <boxGeometry args={[item.w, item.h, item.d + .04]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
    {selected && <mesh position={[0, item.h / 2, 0]}>
      <boxGeometry args={[item.w + .1, item.h + .1, item.d + .14]} />
      <meshBasicMaterial color="#5b8f78" wireframe />
    </mesh>}
  </group>;
  }
  const shape = item.type;
  const color = item.color;
  const mats = c => <meshStandardMaterial color={c} roughness={.78} />;
  const mountY = mountHeight(item);
  const parts = () => {
    if (shape === 'model') return <ImportedFurnitureModel item={item} />;
    if (shape === 'sofa') return <><mesh position={[0, .2, 0]}><boxGeometry args={[item.w, .4, item.d]} />{mats(color)}</mesh><mesh position={[0, .52, -item.d * .35]}><boxGeometry args={[item.w, .58, item.d * .3]} />{mats(color)}</mesh>{[-.32, .32].map((x, i) => <mesh key={i} position={[x, .48, item.d * .12]}><boxGeometry args={[.12, .5, item.d * .78]} />{mats(color)}</mesh>)}</>;
    if (shape === 'bed') return <><mesh position={[0, .12, 0]}><boxGeometry args={[item.w, .24, item.d]} />{mats('#8b725c')}</mesh><mesh position={[0, .28, 0]}><boxGeometry args={[item.w * .96, .12, item.d * .94]} />{mats('#f0e9dc')}</mesh><mesh position={[-item.w * .24, .39, -item.d * .34]}><boxGeometry args={[item.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh><mesh position={[item.w * .24, .39, -item.d * .34]}><boxGeometry args={[item.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh></>;
    if (shape === 'table' || shape === 'desk') return <><mesh position={[0, item.h - .06, 0]}><boxGeometry args={[item.w, .12, item.d]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * (item.w / 2 - .08), item.h / 2 - .06, b * (item.d / 2 - .08)]}><boxGeometry args={[.07, item.h - .12, .07]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'chair') return <><mesh position={[0, .43, 0]}><boxGeometry args={[item.w, .12, item.d]} />{mats(color)}</mesh><mesh position={[0, .68, -item.d * .42]}><boxGeometry args={[item.w, .42, .09]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * item.w * .38, .2, b * item.d * .38]}><boxGeometry args={[.045, .4, .045]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'tv') return <><mesh position={[0, .28, 0]}><boxGeometry args={[item.w, .56, item.d]} />{mats(color)}</mesh><mesh position={[0, .78, -.03]}><boxGeometry args={[item.w * .88, .52, .055]} />{mats('#25292d')}</mesh><mesh position={[0, .78, .002]}><boxGeometry args={[item.w * .82, .44, .012]} />{mats('#667b85')}</mesh></>;
    if (shape === 'fridge') return <><mesh position={[0, item.h / 2, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[item.w * .32, item.h * .54, item.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh><mesh position={[item.w * .32, item.h * .25, item.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh></>;
    if (shape === 'rug') return <><mesh position={[0, .013, 0]}><boxGeometry args={[item.w, .026, item.d]} />{mats(color)}</mesh><mesh position={[0, .03, 0]}><boxGeometry args={[item.w * .84, .008, item.d * .84]} /><meshStandardMaterial color="#f3ede2" roughness={1} /></mesh></>;
    if (shape === 'carpet') return <mesh position={[0, .018, 0]}><boxGeometry args={[item.w, .036, item.d]} />{mats(color)}</mesh>;
    if (shape === 'window') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w * .8, item.h * .62, item.d + .02]} /><meshStandardMaterial color="#a9c6d4" roughness={.35} /></mesh><mesh position={[0, mountY, item.d / 2 + .015]}><boxGeometry args={[.04, item.h * .62, .02]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .015]}><boxGeometry args={[item.w * .8, .04, .02]} />{mats(color)}</mesh></>;
    if (shape === 'frame') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .005]}><boxGeometry args={[item.w * .72, item.h * .72, .012]} /><meshStandardMaterial color="#a9bcc7" roughness={.9} /></mesh></>;
    if (shape === 'plant') return <><mesh position={[0, .16, 0]}><cylinderGeometry args={[.17, .13, .32, 16]} /><meshStandardMaterial color="#a9714b" roughness={.9} /></mesh><mesh position={[0, .55, 0]}><cylinderGeometry args={[.02, .03, .45, 8]} />{mats('#7a5c3e')}</mesh><mesh position={[0, .92, 0]}><icosahedronGeometry args={[.3, 0]} />{mats(color)}</mesh><mesh position={[.13, .76, .06]}><icosahedronGeometry args={[.17, 0]} />{mats(color)}</mesh></>;
    if (shape === 'washing') return <><mesh position={[0, item.h / 2, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, item.h * .58, item.d / 2 + .006]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.2, .2, .02, 24]} /><meshStandardMaterial color="#c3ccd0" roughness={.4} /></mesh><mesh position={[0, item.h - .04, 0]}><boxGeometry args={[item.w * .9, .05, item.d * .9]} />{mats('#d4dade')}</mesh></>;
    if (shape === 'floor' || shape === 'hallfloor') return <mesh position={[0, .011, 0]}><boxGeometry args={[item.w, .022, item.d]} />{mats(color)}</mesh>;
    if (shape === 'outlet') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .004]}><boxGeometry args={[item.w * .7, item.h * .55, .012]} /><meshStandardMaterial color="#9aa0a4" roughness={.6} /></mesh><mesh position={[-item.w * .18, mountY + item.h * .14, item.d / 2 + .012]}><boxGeometry args={[.018, .03, .008]} />{mats('#6f7478')}</mesh><mesh position={[item.w * .18, mountY + item.h * .14, item.d / 2 + .012]}><boxGeometry args={[.018, .03, .008]} />{mats('#6f7478')}</mesh></>;
    return <><mesh position={[0, .04, 0]}><cylinderGeometry args={[.16, .16, .08, 24]} />{mats(color)}</mesh><mesh position={[0, item.h * .52, 0]}><cylinderGeometry args={[.025, .025, item.h * .92, 12]} />{mats('#77736a')}</mesh><mesh position={[0, item.h * .94, 0]}><coneGeometry args={[.17, .2, 24]} />{mats(color)}</mesh></>;
  };
  return <group position={[item.x, 0, item.z]} rotation={[0, item.rot, 0]} onClick={e => {
    e.stopPropagation();
    onSelect(item.id);
  }} onPointerDown={event => {
    if (editable && drag.begin(event, item)) onSelect(item.id);
  }} onPointerUp={drag.end} onPointerCancel={drag.end} onLostPointerCapture={drag.end} onPointerMove={event => {
    drag.move(event, (x, z) => onMove(item.id, x, z));
  }}>
  {parts()}
  {selected && (item.wallMount ? <mesh position={[0, mountY, 0]}><boxGeometry args={[item.w + .08, item.h + .08, item.d + .08]} /><meshBasicMaterial color="#5b8f78" wireframe /></mesh> : <mesh position={[0, .015, 0]}><boxGeometry args={[item.w + .12, .018, item.d + .12]} /><meshBasicMaterial color="#5b8f78" wireframe /></mesh>)}
 </group>;
}
