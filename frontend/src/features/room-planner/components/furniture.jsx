import React from 'react';
import { useFurnitureDrag } from '../hooks/use-furniture-drag';
import { ImportedFurnitureModel } from './imported-furniture-model';
import { mountHeight } from '../utils/furniture';
import { furnitureSupport } from '../utils/floor-plan-furniture';
import { isWallBackedItem } from '../utils/wall-items';
import { catalog } from '../data/catalog';
export function Furniture({
  item,
  items = [],
  selected,
  onSelect,
  onMove,
  onMoveStart,
  onMoveEnd,
  editable = true
}) {
  const drag = useFurnitureDrag(editable, onMoveStart, onMoveEnd);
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
  const baseSize = catalog.find(entry => entry.type === shape);
  const dimensions = baseSize ? { ...item, ...baseSize } : item;
  const mats = c => <meshStandardMaterial color={c} roughness={.78} />;
  const mountY = mountHeight(item);
  // 天板の上に収まる卓上家具は、支持面の高さを底面として描く。はみ出すと床へ戻る。
  const support = furnitureSupport(item, items.filter(entry => entry.surface === true));
  const baseY = support ? support.h : 0;
  const parts = () => {
    if (shape === 'model') return <ImportedFurnitureModel item={item} />;
    if (shape === 'sofa') return <><mesh position={[0, .2, 0]}><boxGeometry args={[dimensions.w, .4, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .52, -dimensions.d * .35]}><boxGeometry args={[dimensions.w, .58, dimensions.d * .3]} />{mats(color)}</mesh>{[-.32, .32].map((x, i) => <mesh key={i} position={[x, .48, dimensions.d * .12]}><boxGeometry args={[.12, .5, dimensions.d * .78]} />{mats(color)}</mesh>)}</>;
    if (shape === 'bed') return <><mesh position={[0, .12, 0]}><boxGeometry args={[dimensions.w, .24, dimensions.d]} />{mats('#8b725c')}</mesh><mesh position={[0, .28, 0]}><boxGeometry args={[dimensions.w * .96, .12, dimensions.d * .94]} />{mats('#f0e9dc')}</mesh><mesh position={[-dimensions.w * .24, .39, -dimensions.d * .34]}><boxGeometry args={[dimensions.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh><mesh position={[dimensions.w * .24, .39, -dimensions.d * .34]}><boxGeometry args={[dimensions.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh></>;
    if (shape === 'table' || shape === 'desk') return <><mesh position={[0, dimensions.h - .06, 0]}><boxGeometry args={[dimensions.w, .12, dimensions.d]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * (dimensions.w / 2 - .08), dimensions.h / 2 - .06, b * (dimensions.d / 2 - .08)]}><boxGeometry args={[.07, dimensions.h - .12, .07]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'chair') return <><mesh position={[0, .43, 0]}><boxGeometry args={[dimensions.w, .12, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .68, -dimensions.d * .42]}><boxGeometry args={[dimensions.w, .42, .09]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * dimensions.w * .38, .2, b * dimensions.d * .38]}><boxGeometry args={[.045, .4, .045]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'tv') return <><mesh position={[0, .28, 0]}><boxGeometry args={[dimensions.w, .56, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .78, -.03]}><boxGeometry args={[dimensions.w * .88, .52, .055]} />{mats('#25292d')}</mesh><mesh position={[0, .78, .002]}><boxGeometry args={[dimensions.w * .82, .44, .012]} />{mats('#667b85')}</mesh></>;
    if (shape === 'fridge') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[dimensions.w * .32, dimensions.h * .54, dimensions.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh><mesh position={[dimensions.w * .32, dimensions.h * .25, dimensions.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh></>;
    if (shape === 'rug') return <><mesh position={[0, .013, 0]}><boxGeometry args={[dimensions.w, .026, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .03, 0]}><boxGeometry args={[dimensions.w * .84, .008, dimensions.d * .84]} /><meshStandardMaterial color="#f3ede2" roughness={1} /></mesh></>;
    if (shape === 'carpet') return <mesh position={[0, .018, 0]}><boxGeometry args={[dimensions.w, .036, dimensions.d]} />{mats(color)}</mesh>;
    if (shape === 'window') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w * .8, item.h * .62, item.d + .02]} /><meshStandardMaterial color="#a9c6d4" roughness={.35} /></mesh><mesh position={[0, mountY, item.d / 2 + .015]}><boxGeometry args={[.04, item.h * .62, .02]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .015]}><boxGeometry args={[item.w * .8, .04, .02]} />{mats(color)}</mesh></>;
    if (shape === 'frame') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .005]}><boxGeometry args={[item.w * .72, item.h * .72, .012]} /><meshStandardMaterial color="#a9bcc7" roughness={.9} /></mesh></>;
    if (shape === 'plant') return <><mesh position={[0, .16, 0]}><cylinderGeometry args={[.17, .13, .32, 16]} /><meshStandardMaterial color="#a9714b" roughness={.9} /></mesh><mesh position={[0, .55, 0]}><cylinderGeometry args={[.02, .03, .45, 8]} />{mats('#7a5c3e')}</mesh><mesh position={[0, .92, 0]}><icosahedronGeometry args={[.3, 0]} />{mats(color)}</mesh><mesh position={[.13, .76, .06]}><icosahedronGeometry args={[.17, 0]} />{mats(color)}</mesh></>;
    if (shape === 'tablelamp') return <><mesh position={[0, .025, 0]}><cylinderGeometry args={[.09, .11, .05, 16]} />{mats(color)}</mesh><mesh position={[0, .22, 0]}><cylinderGeometry args={[.015, .02, .32, 8]} />{mats('#77736a')}</mesh><mesh position={[0, .42, 0]}><coneGeometry args={[.1, .16, 16]} /><meshStandardMaterial color="#f2dfae" roughness={.9} emissive="#ffdf9e" emissiveIntensity={.35} /></mesh></>;
    if (shape === 'washing') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .58, dimensions.d / 2 + .006]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.2, .2, .02, 24]} /><meshStandardMaterial color="#c3ccd0" roughness={.4} /></mesh><mesh position={[0, dimensions.h - .04, 0]}><boxGeometry args={[dimensions.w * .9, .05, dimensions.d * .9]} />{mats('#d4dade')}</mesh></>;
    if (shape === 'floor' || shape === 'hallfloor') return <mesh position={[0, .011, 0]}><boxGeometry args={[dimensions.w, .022, dimensions.d]} />{mats(color)}</mesh>;
    if (shape === 'outlet') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .004]}><boxGeometry args={[item.w * .7, item.h * .55, .012]} /><meshStandardMaterial color="#9aa0a4" roughness={.6} /></mesh><mesh position={[-item.w * .18, mountY + item.h * .14, item.d / 2 + .012]}><boxGeometry args={[.018, .03, .008]} />{mats('#6f7478')}</mesh><mesh position={[item.w * .18, mountY + item.h * .14, item.d / 2 + .012]}><boxGeometry args={[.018, .03, .008]} />{mats('#6f7478')}</mesh></>;
    return <><mesh position={[0, .04, 0]}><cylinderGeometry args={[.16, .16, .08, 24]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .52, 0]}><cylinderGeometry args={[.025, .025, dimensions.h * .92, 12]} />{mats('#77736a')}</mesh><mesh position={[0, dimensions.h * .94, 0]}><coneGeometry args={[.17, .2, 24]} />{mats(color)}</mesh></>;
  };
  // 壁掛けアイテムは取付高さが絶対値のためスケールせず実寸で描く。
  const shapeScale = baseSize && !item.wallMount ? [item.w / baseSize.w, item.h / baseSize.h, item.d / baseSize.d] : [1, 1, 1];
  return <group position={[item.x, baseY, item.z]} rotation={[0, item.rot, 0]} onClick={e => {
    e.stopPropagation();
    onSelect(item.id);
  }} onPointerDown={event => {
    if (editable && drag.begin(event, item)) onSelect(item.id);
  }} onPointerUp={drag.end} onPointerCancel={drag.end} onLostPointerCapture={drag.end} onPointerMove={event => {
    drag.move(event, (x, z) => onMove(item.id, x, z));
  }}>
  <group scale={shapeScale}>{parts()}</group>
  {selected && (item.wallMount ? <mesh position={[0, mountY, 0]}><boxGeometry args={[item.w + .08, item.h + .08, item.d + .08]} /><meshBasicMaterial color="#5b8f78" wireframe /></mesh> : <mesh position={[0, .015, 0]}><boxGeometry args={[item.w + .12, .018, item.d + .12]} /><meshBasicMaterial color="#5b8f78" wireframe /></mesh>)}
 </group>;
}
