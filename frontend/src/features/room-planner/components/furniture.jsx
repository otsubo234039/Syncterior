import React from 'react';
import { useFurnitureDrag } from '../hooks/use-furniture-drag';
import { ImportedFurnitureModel } from './imported-furniture-model';
import { catalog } from '../data/catalog';
export function Furniture({
  item,
  selected,
  onSelect,
  onMove,
  editable = true
}) {
  const drag = useFurnitureDrag(editable);
  const shape = item.type;
  const color = item.color;
  const baseSize = catalog.find(entry => entry.type === shape);
  const dimensions = baseSize ? { ...item, ...baseSize } : item;
  const mats = c => <meshStandardMaterial color={c} roughness={.78} />;
  const parts = () => {
    if (shape === 'model') return <ImportedFurnitureModel item={item} />;
    if (shape === 'sofa') return <><mesh position={[0, .2, 0]}><boxGeometry args={[dimensions.w, .4, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .52, -dimensions.d * .35]}><boxGeometry args={[dimensions.w, .58, dimensions.d * .3]} />{mats(color)}</mesh>{[-.32, .32].map((x, i) => <mesh key={i} position={[x, .48, dimensions.d * .12]}><boxGeometry args={[.12, .5, dimensions.d * .78]} />{mats(color)}</mesh>)}</>;
    if (shape === 'bed') return <><mesh position={[0, .12, 0]}><boxGeometry args={[dimensions.w, .24, dimensions.d]} />{mats('#8b725c')}</mesh><mesh position={[0, .28, 0]}><boxGeometry args={[dimensions.w * .96, .12, dimensions.d * .94]} />{mats('#f0e9dc')}</mesh><mesh position={[-dimensions.w * .24, .39, -dimensions.d * .34]}><boxGeometry args={[dimensions.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh><mesh position={[dimensions.w * .24, .39, -dimensions.d * .34]}><boxGeometry args={[dimensions.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh></>;
    if (shape === 'table' || shape === 'desk') return <><mesh position={[0, dimensions.h - .06, 0]}><boxGeometry args={[dimensions.w, .12, dimensions.d]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * (dimensions.w / 2 - .08), dimensions.h / 2 - .06, b * (dimensions.d / 2 - .08)]}><boxGeometry args={[.07, dimensions.h - .12, .07]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'chair') return <><mesh position={[0, .43, 0]}><boxGeometry args={[dimensions.w, .12, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .68, -dimensions.d * .42]}><boxGeometry args={[dimensions.w, .42, .09]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * dimensions.w * .38, .2, b * dimensions.d * .38]}><boxGeometry args={[.045, .4, .045]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'tv') return <><mesh position={[0, .28, 0]}><boxGeometry args={[dimensions.w, .56, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .78, -.03]}><boxGeometry args={[dimensions.w * .88, .52, .055]} />{mats('#25292d')}</mesh><mesh position={[0, .78, .002]}><boxGeometry args={[dimensions.w * .82, .44, .012]} />{mats('#667b85')}</mesh></>;
    if (shape === 'fridge') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[dimensions.w * .32, dimensions.h * .54, dimensions.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh><mesh position={[dimensions.w * .32, dimensions.h * .25, dimensions.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh></>;
    return <><mesh position={[0, .04, 0]}><cylinderGeometry args={[.16, .16, .08, 24]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .52, 0]}><cylinderGeometry args={[.025, .025, dimensions.h * .92, 12]} />{mats('#77736a')}</mesh><mesh position={[0, dimensions.h * .94, 0]}><coneGeometry args={[.17, .2, 24]} />{mats(color)}</mesh></>;
  };
  const shapeScale = baseSize ? [item.w / baseSize.w, item.h / baseSize.h, item.d / baseSize.d] : [1, 1, 1];
  return <group position={[item.x, 0, item.z]} rotation={[0, item.rot, 0]} onClick={e => {
    e.stopPropagation();
    onSelect(item.id);
  }} onPointerDown={event => {
    if (editable && drag.begin(event, item)) onSelect(item.id);
  }} onPointerUp={drag.end} onPointerCancel={drag.end} onLostPointerCapture={drag.end} onPointerMove={event => {
    drag.move(event, (x, z) => onMove(item.id, x, z));
  }}>
  <group scale={shapeScale}>{parts()}</group>
  {selected && <mesh position={[0, .015, 0]}><boxGeometry args={[item.w + .12, .018, item.d + .12]} /><meshBasicMaterial color="#5b8f78" wireframe /></mesh>}
 </group>;
}
