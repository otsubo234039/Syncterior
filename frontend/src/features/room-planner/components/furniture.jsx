import React from 'react';
import { useFurnitureDrag } from '../hooks/use-furniture-drag';
import { ImportedFurnitureModel } from './imported-furniture-model';
import { mountHeight } from '../utils/furniture';
import { furnitureSupport, surfaceItems } from '../utils/floor-plan-furniture';
import { isWallBackedItem } from '../utils/wall-items';
import { catalog, outletVariants } from '../data/catalog';

// コンセントの差し込み口レイアウト（1モジュール分）。fx/fy は本体サイズに対する割合、w/h はメートル、rot はZ回転。
const outletHole = (fx, fy, w, h, extra = {}) => ({ fx, fy, w, h, ...extra });
const outletStandards = {
  jp2: [outletHole(-.18, .14, .018, .03), outletHole(.18, .14, .018, .03)],
  jp3: [outletHole(-.26, .14, .018, .03), outletHole(0, .14, .018, .03), outletHole(.26, .14, .018, .03)],
  jpUsb: [outletHole(-.18, .14, .018, .03), outletHole(.18, .14, .018, .03),
    outletHole(-.3, -.2, .014, .02, { color: '#4a5568' }), outletHole(.3, -.2, .014, .02, { color: '#4a5568' })],
  us: [outletHole(-.16, .12, .014, .042), outletHole(.16, .12, .014, .032), outletHole(0, -.18, .013, .013)],
  eu: [outletHole(-.17, .08, .02, .02), outletHole(.17, .08, .02, .02),
    outletHole(-.44, .02, .007, .034), outletHole(.44, .02, .007, .034)],
  uk: [outletHole(-.16, -.06, .014, .034), outletHole(.16, -.06, .014, .034), outletHole(0, .26, .04, .012)],
  au: [outletHole(-.17, .12, .032, .011, { rot: .4 }), outletHole(.17, .12, .032, .011, { rot: -.4 }), outletHole(0, -.18, .011, .028)]
};

// 連結コンセントはモジュールを上下に積む。fy はモジュール高に合わせて圧縮し、cy は本体高に対する中心位置。
const stackOutletModules = (holes, count) => {
  if (count <= 1) return [{ cy: 0, ph: .55, holes }];
  const ph = count === 2 ? .4 : .28;
  const step = count === 2 ? .56 : .3;
  const squash = ph / .7;
  return Array.from({ length: count }, (_, index) => {
    const cy = (index - (count - 1) / 2) * step;
    return { cy, ph, holes: holes.map(hole => ({ ...hole, fy: cy + hole.fy * squash })) };
  });
};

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
  // 開口アイテムは図面が正本。ドラッグは壁に沿った移動として開口のoffsetへ反映される。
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
  const baseSize = catalog.find(entry => entry.type === shape);
  const dimensions = baseSize ? { ...item, ...baseSize } : item;
  const color = item.color ?? baseSize?.color;
  const mats = c => <meshStandardMaterial color={c} roughness={.78} />;
  const mountY = mountHeight(item);
  // 天板の上に収まる卓上家具は、支持面の高さを底面として描く。はみ出すと床へ戻る。
  const support = furnitureSupport(item, surfaceItems(items));
  const baseY = support ? support.h : 0;
  const parts = () => {
    if (shape === 'model') return <ImportedFurnitureModel item={item} />;
    if (shape === 'sofa') return <><mesh position={[0, .2, 0]}><boxGeometry args={[dimensions.w, .4, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .52, -dimensions.d * .35]}><boxGeometry args={[dimensions.w, .58, dimensions.d * .3]} />{mats(color)}</mesh>{[-.32, .32].map((x, i) => <mesh key={i} position={[x, .48, dimensions.d * .12]}><boxGeometry args={[.12, .5, dimensions.d * .78]} />{mats(color)}</mesh>)}</>;
    if (shape === 'bed') return <><mesh position={[0, .12, 0]}><boxGeometry args={[dimensions.w, .24, dimensions.d]} />{mats('#8b725c')}</mesh><mesh position={[0, .28, 0]}><boxGeometry args={[dimensions.w * .96, .12, dimensions.d * .94]} />{mats('#f0e9dc')}</mesh><mesh position={[-dimensions.w * .24, .39, -dimensions.d * .34]}><boxGeometry args={[dimensions.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh><mesh position={[dimensions.w * .24, .39, -dimensions.d * .34]}><boxGeometry args={[dimensions.w * .38, .12, .36]} />{mats('#fffaf0')}</mesh></>;
    if (shape === 'table' || shape === 'desk') return <><mesh position={[0, dimensions.h - .06, 0]}><boxGeometry args={[dimensions.w, .12, dimensions.d]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * (dimensions.w / 2 - .08), dimensions.h / 2 - .06, b * (dimensions.d / 2 - .08)]}><boxGeometry args={[.07, dimensions.h - .12, .07]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'shelf') {
      const tiers = Number.isInteger(dimensions.shelfTiers) && dimensions.shelfTiers > 0 ? dimensions.shelfTiers : 4;
      const boardYs = Array.from({ length: tiers }, (_, i) => item.h * (i + 1) / (tiers + 1));
      return <><mesh position={[-item.w / 2 + .02, item.h / 2, 0]}><boxGeometry args={[.04, item.h, item.d]} />{mats(color)}</mesh><mesh position={[item.w / 2 - .02, item.h / 2, 0]}><boxGeometry args={[.04, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, item.h / 2, -item.d / 2 + .015]}><boxGeometry args={[item.w - .08, item.h, .03]} />{mats(color)}</mesh><mesh position={[0, item.h - .02, 0]}><boxGeometry args={[item.w, .04, item.d]} />{mats(color)}</mesh><mesh position={[0, .02, 0]}><boxGeometry args={[item.w, .04, item.d]} />{mats(color)}</mesh>
        {boardYs.map((y, i) => <mesh key={i} position={[0, y - .015, -.005]}><boxGeometry args={[item.w - .08, .03, item.d - .08]} />{mats(color)}</mesh>)}</>;
    }
    if (shape === 'chair') return <><mesh position={[0, .43, 0]}><boxGeometry args={[dimensions.w, .12, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .68, -dimensions.d * .42]}><boxGeometry args={[dimensions.w, .42, .09]} />{mats(color)}</mesh>{[-1, 1].flatMap(a => [-1, 1].map(b => <mesh key={a + ',' + b} position={[a * dimensions.w * .38, .2, b * dimensions.d * .38]}><boxGeometry args={[.045, .4, .045]} />{mats('#8a6a4d')}</mesh>))}</>;
    if (shape === 'tv') return <><mesh position={[0, dimensions.h * .55, 0]}><boxGeometry args={[dimensions.w, dimensions.h * .9, .05]} />{mats('#25292d')}</mesh><mesh position={[0, dimensions.h * .55, .032]}><boxGeometry args={[dimensions.w * .92, dimensions.h * .78, .012]} /><meshStandardMaterial color="#667b85" roughness={.35} /></mesh></>;
    if (shape === 'tvstand') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, dimensions.h - .015, 0]}><boxGeometry args={[dimensions.w * .96, .03, dimensions.d * .96]} />{mats('#5c4632')}</mesh></>;
    if (shape === 'fridge') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[dimensions.w * .32, dimensions.h * .54, dimensions.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh><mesh position={[dimensions.w * .32, dimensions.h * .25, dimensions.d / 2 + .008]}><boxGeometry args={[.025, .07, .015]} />{mats('#6f7a80')}</mesh></>;
    if (shape === 'rug') return <><mesh position={[0, .013, 0]}><boxGeometry args={[dimensions.w, .026, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, .03, 0]}><boxGeometry args={[dimensions.w * .84, .008, dimensions.d * .84]} /><meshStandardMaterial color="#f3ede2" roughness={1} /></mesh></>;
    if (shape === 'carpet') return <mesh position={[0, .018, 0]}><boxGeometry args={[dimensions.w, .036, dimensions.d]} />{mats(color)}</mesh>;
    if (shape === 'door') {
      // 扉板は左端を蝶番として開閉する。開口の枠は壁に残し、板だけが振れる。
      const open = item.open === true;
      const doorColor = item.opening ? (item.color ?? '#7a5c3d') : (color ?? '#7a5c3d');
      return <>
        <mesh position={[0, mountY + item.h / 2 - .03, 0]}><boxGeometry args={[item.w, .06, item.d + .02]} /><meshStandardMaterial color={doorColor} roughness={.7} /></mesh>
        {[-1, 1].map(side => <mesh key={side} position={[side * (item.w / 2 - .03), mountY, 0]}><boxGeometry args={[.06, item.h, item.d + .02]} /><meshStandardMaterial color={doorColor} roughness={.7} /></mesh>)}
        <group position={[-item.w / 2, 0, 0]} rotation={[0, open ? -1.9 : 0, 0]}>
          <mesh position={[item.w / 2, mountY, 0]}><boxGeometry args={[item.w * .96, item.h * .94, .045]} /><meshStandardMaterial color={doorColor} roughness={.7} /></mesh>
          <mesh position={[item.w * .68, mountY, .032]}><boxGeometry args={[item.w * .18, item.h * .68, .012]} /><meshStandardMaterial color={doorColor} roughness={.7} /></mesh>
          <mesh position={[item.w * .68, mountY, .045]}><sphereGeometry args={[.024, 10, 10]} /><meshStandardMaterial color="#c9a24b" metalness={.7} roughness={.3} /></mesh>
        </group>
      </>;
    }
    if (shape === 'glassdoor') {
      // ガラス引き戸。開くと一枚のパネルが他のパネルの手前へスライドする。
      const frame = '#5f666b';
      const glass = '#a8cfe0';
      const base = mountY - item.h / 2;
      const panels = 3;
      const pw = item.w / panels;
      const slide = item.open === true ? -item.w * .4 : 0;
      return <>
        <mesh position={[0, base + item.h - .02, 0]}><boxGeometry args={[item.w, .04, item.d]} /><meshStandardMaterial color={frame} roughness={.5} metalness={.4} /></mesh>
        <mesh position={[0, base + .02, 0]}><boxGeometry args={[item.w, .04, item.d]} /><meshStandardMaterial color={frame} roughness={.5} metalness={.4} /></mesh>
        {[-1, 1].map(side => <mesh key={side} position={[side * (item.w / 2 - .02), base + item.h / 2, 0]}><boxGeometry args={[.04, item.h, item.d]} /><meshStandardMaterial color={frame} roughness={.5} metalness={.4} /></mesh>)}
        {Array.from({ length: panels }, (_, i) => {
          const x = -item.w / 2 + pw * (i + .5);
          const moved = i === panels - 1 ? slide : 0;
          return <group key={i} position={[x + moved, base + item.h / 2, 0]}>
            <mesh><boxGeometry args={[pw - .015, item.h - .08, item.d * .72]} /><meshStandardMaterial color={glass} transparent opacity={.32} roughness={.15} metalness={.1} /></mesh>
            <mesh position={[0, 0, item.d * .42]}><boxGeometry args={[pw - .015, .03, .015]} /><meshStandardMaterial color={frame} roughness={.5} metalness={.4} /></mesh>
          </group>;
        })}
      </>;
    }
    if (shape === 'window') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w * .8, item.h * .62, item.d + .02]} /><meshStandardMaterial color="#a9c6d4" roughness={.35} /></mesh><mesh position={[0, mountY, item.d / 2 + .015]}><boxGeometry args={[.04, item.h * .62, .02]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .015]}><boxGeometry args={[item.w * .8, .04, .02]} />{mats(color)}</mesh></>;
    if (shape === 'frame') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .005]}><boxGeometry args={[item.w * .72, item.h * .72, .012]} /><meshStandardMaterial color="#a9bcc7" roughness={.9} /></mesh></>;
    if (shape === 'plant') return <><mesh position={[0, .16, 0]}><cylinderGeometry args={[.17, .13, .32, 16]} /><meshStandardMaterial color="#a9714b" roughness={.9} /></mesh><mesh position={[0, .55, 0]}><cylinderGeometry args={[.02, .03, .45, 8]} />{mats('#7a5c3e')}</mesh><mesh position={[0, .92, 0]}><icosahedronGeometry args={[.3, 0]} />{mats(color)}</mesh><mesh position={[.13, .76, .06]}><icosahedronGeometry args={[.17, 0]} />{mats(color)}</mesh></>;
    if (shape === 'tablelamp') return <><mesh position={[0, .025, 0]}><cylinderGeometry args={[.09, .11, .05, 16]} />{mats(color)}</mesh><mesh position={[0, .22, 0]}><cylinderGeometry args={[.015, .02, .32, 8]} />{mats('#77736a')}</mesh><mesh position={[0, .42, 0]}><coneGeometry args={[.1, .16, 16]} /><meshStandardMaterial color="#f2dfae" roughness={.9} emissive="#ffdf9e" emissiveIntensity={.35} /></mesh></>;
    if (shape === 'washing') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .58, dimensions.d / 2 + .006]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.2, .2, .02, 24]} /><meshStandardMaterial color="#c3ccd0" roughness={.4} /></mesh><mesh position={[0, dimensions.h - .04, 0]}><boxGeometry args={[dimensions.w * .9, .05, dimensions.d * .9]} />{mats('#d4dade')}</mesh></>;
    if (shape === 'floor' || shape === 'hallfloor') return <mesh position={[0, .011, 0]}><boxGeometry args={[dimensions.w, .022, dimensions.d]} />{mats(color)}</mesh>;
    if (shape === 'outlet') {
      const spec = outletVariants.find(option => option.id === (item.variant ?? '2')) ?? outletVariants[0];
      const modules = stackOutletModules(outletStandards[spec.std], spec.stack);
      const holeZ = item.d / 2 + .012;
      return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh>
        {modules.map((module, index) => <mesh key={index} position={[0, mountY + module.cy * item.h, item.d / 2 + .004]}><boxGeometry args={[item.w * .7, item.h * module.ph, .012]} /><meshStandardMaterial color="#9aa0a4" roughness={.6} /></mesh>)}
        {modules.flatMap((module, moduleIndex) => module.holes.map((hole, index) => <mesh key={`${moduleIndex}-${index}`} position={[hole.fx * item.w, mountY + hole.fy * item.h, holeZ]} rotation={hole.rot ? [0, 0, hole.rot] : undefined}><boxGeometry args={[hole.w, hole.h, .008]} />{mats(hole.color ?? '#6f7478')}</mesh>))}</>;
    }
    if (shape === 'aircon') return <><mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d]} />{mats(color)}</mesh><mesh position={[0, mountY, item.d / 2 + .01]}><boxGeometry args={[item.w * .84, item.h * .5, .02]} /><meshStandardMaterial color="#9aa4a8" roughness={.5} /></mesh>{[-.09, 0, .09].map((offset, i) => <mesh key={i} position={[0, mountY + offset * item.h, item.d / 2 + .025]}><boxGeometry args={[item.w * .68, .014, .012]} />{mats('#6f7478')}</mesh>)}</>;
    if (shape === 'vacuum') return <><mesh position={[0, .3, 0]}><cylinderGeometry args={[.13, .15, .6, 16]} />{mats(color)}</mesh><mesh position={[0, .66, 0]}><cylinderGeometry args={[.07, .1, .12, 16]} />{mats(color)}</mesh><mesh position={[.16, .5, 0]} rotation={[0, 0, -.6]}><boxGeometry args={[.03, .42, .05]} />{mats('#77736a')}</mesh><mesh position={[-.14, .05, .14]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.045, .045, .32, 10]} />{mats('#8a6a4d')}</mesh></>;
    if (shape === 'fan') return <><mesh position={[0, .03, 0]}><cylinderGeometry args={[.21, .23, .06, 20]} />{mats(color)}</mesh><mesh position={[0, .37, 0]}><cylinderGeometry args={[.025, .03, .64, 8]} />{mats('#8a8f94')}</mesh><mesh position={[0, .74, .03]}><boxGeometry args={[.38, .3, .13]} />{mats(color)}</mesh><mesh position={[0, .74, .1]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.115, .115, .02, 20]} /><meshStandardMaterial color="#aeb6ba" roughness={.4} /></mesh><mesh position={[0, .97, .03]}><boxGeometry args={[.05, .08, .05]} />{mats(color)}</mesh></>;
    if (shape === 'humidifier') return <><mesh position={[0, .16, 0]}><cylinderGeometry args={[.1, .12, .32, 16]} />{mats(color)}</mesh><mesh position={[0, .35, 0]}><cylinderGeometry args={[.12, .1, .06, 16]} />{mats('#e8ecee')}</mesh><mesh position={[.09, .31, 0]}><boxGeometry args={[.05, .07, .05]} />{mats('#9fb4bd')}</mesh></>;
    if (shape === 'microwave') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[-dimensions.w * .18, dimensions.h * .55, dimensions.d / 2 + .008]}><boxGeometry args={[dimensions.w * .42, dimensions.h * .62, .015]} /><meshStandardMaterial color="#3a4045" roughness={.3} /></mesh><mesh position={[dimensions.w * .28, dimensions.h * .78, dimensions.d / 2 + .012]}><boxGeometry args={[dimensions.w * .16, .02, .01]} />{mats('#8b9297')}</mesh><mesh position={[dimensions.w * .28, dimensions.h * .55, dimensions.d / 2 + .012]}><boxGeometry args={[dimensions.w * .14, .16, .01]} />{mats('#8b9297')}</mesh></>;
    if (shape === 'speaker') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .68, dimensions.d / 2 + .006]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[dimensions.w * .3, dimensions.w * .3, .015, 20]} /><meshStandardMaterial color="#8b9297" roughness={.5} /></mesh><mesh position={[0, dimensions.h * .32, dimensions.d / 2 + .006]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[dimensions.w * .38, dimensions.w * .38, .015, 20]} /><meshStandardMaterial color="#8b9297" roughness={.5} /></mesh></>;
    if (shape === 'books') return <><mesh position={[0, .045, 0]}><boxGeometry args={[dimensions.w, .09, dimensions.d]} />{mats('#7a4a3a')}</mesh><mesh position={[.02, .115, -.01]} rotation={[0, .18, 0]}><boxGeometry args={[dimensions.w * .88, .05, dimensions.d * .9]} />{mats('#4c5e46')}</mesh><mesh position={[-.015, .15, .015]} rotation={[0, -.14, 0]}><boxGeometry args={[dimensions.w * .8, .035, dimensions.d * .85]} />{mats('#b8a06a')}</mesh></>;
    if (shape === 'clock') return <><mesh position={[0, .08, 0]}><cylinderGeometry args={[.08, .09, .16, 20]} />{mats(color)}</mesh><mesh position={[0, .17, 0]}><cylinderGeometry args={[.085, .085, .02, 20]} /><meshStandardMaterial color="#e8e4d8" roughness={.6} /></mesh><mesh position={[0, .185, 0]}><boxGeometry args={[.015, .05, .01]} />{mats('#333')}</mesh><mesh position={[.025, .17, 0]}><boxGeometry args={[.03, .012, .01]} />{mats('#333')}</mesh></>;
    if (shape === 'monitor') return <><mesh position={[0, .012, 0]}><boxGeometry args={[.24, .024, .18]} />{mats('#4c4f52')}</mesh><mesh position={[0, .15, 0]}><boxGeometry args={[.04, .26, .04]} />{mats('#4c4f52')}</mesh><mesh position={[0, dimensions.h * .55, 0]}><boxGeometry args={[dimensions.w, dimensions.h * .82, .045]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .55, .026]}><boxGeometry args={[dimensions.w * .92, dimensions.h * .72, .01]} /><meshStandardMaterial color="#3d5666" roughness={.3} /></mesh></>;
    if (shape === 'laptop') return <><mesh position={[0, .012, .01]}><boxGeometry args={[dimensions.w, .024, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .55, -dimensions.d * .38]} rotation={[-.35, 0, 0]}><boxGeometry args={[dimensions.w, dimensions.h * .9, .016]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .55 + .008, -dimensions.d * .38 + .012]} rotation={[-.35, 0, 0]}><boxGeometry args={[dimensions.w * .9, dimensions.h * .78, .008]} /><meshStandardMaterial color="#3d5666" roughness={.3} /></mesh></>;
    if (shape === 'desktop') return <><mesh position={[0, dimensions.h / 2, 0]}><boxGeometry args={[dimensions.w, dimensions.h, dimensions.d]} />{mats(color)}</mesh><mesh position={[0, dimensions.h * .62, dimensions.d / 2 + .006]}><boxGeometry args={[dimensions.w * .8, dimensions.h * .5, .012]} /><meshStandardMaterial color="#8b9297" roughness={.5} /></mesh>{[-.1, 0, .1].map((offset, i) => <mesh key={i} position={[0, dimensions.h * .3 + offset, dimensions.d / 2 + .014]}><cylinderGeometry args={[.018, .018, .008, 12]} /><meshStandardMaterial color="#5f6468" roughness={.6} /></mesh>)}</>;
    if (shape === 'keyboard') return <><mesh position={[0, .012, 0]}><boxGeometry args={[dimensions.w, .024, dimensions.d]} />{mats(color)}</mesh>{[-.16, -.05, .06, .17].map((x, i) => <mesh key={i} position={[x, .03, 0]}><boxGeometry args={[.1, .014, dimensions.d * .8]} />{mats('#2c2f33')}</mesh>)}</>;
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
  {item.opening && <mesh position={[0, mountY, 0]}><boxGeometry args={[item.w, item.h, item.d + .08]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh>}
  {selected && (item.wallMount ? <mesh position={[0, mountY, 0]}><boxGeometry args={[item.w + .08, item.h + .08, item.d + .08]} /><meshBasicMaterial color="#5b8f78" wireframe /></mesh> : <mesh position={[0, .015, 0]}><boxGeometry args={[item.w + .12, .018, item.d + .12]} /><meshBasicMaterial color="#5b8f78" wireframe /></mesh>)}
 </group>;
}
