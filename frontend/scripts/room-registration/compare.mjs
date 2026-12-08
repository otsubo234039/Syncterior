// 同じ6画像の壁・マスクを固定し、変更前後の輪郭と少数の室内・隣室点を比較する。
// 手動比較用で、通常の製品テストの成功件数へ加算しない。
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { detectDrawingRooms } from '../../src/features/room-planner/utils/drawing-room-candidates.js';
import { pointInRoom } from '../../src/features/room-planner/utils/room-name-candidates.js';
import { isRoomOutline, roomLabelPoint } from '../../src/features/room-planner/utils/drawing-annotations.js';
import { polygonArea } from '../../src/features/room-planner/utils/floor-plan.js';
import { polygonContained } from '../../src/features/room-planner/utils/floor-plan-furniture.js';

const baselineSource=execFileSync('git',['show','81ca161:frontend/src/features/room-planner/utils/drawing-room-candidates.js'],{encoding:'utf8'});
const baseline=new Function('isRoomOutline','roomLabelPoint','polygonArea','polygonContained',
  baselineSource.replace(/^import .*;\n/gm,'').replace('export function','function')+'\nreturn detectDrawingRooms;')(isRoomOutline,roomLabelPoint,polygonArea,polygonContained);
const records=JSON.parse(await readFile(new URL('../../docs/drawing-room-candidate-assets/contours.json',import.meta.url),'utf8'));
const references=[
  [[[.4,.7],[.3,.6],[.48,.8]],[.75,.7]],
  [[[.37,.18],[.27,.1],[.47,.27]],[.6,.18]],
  [[[.7,.42],[.54,.34],[.9,.53]],[.3,.42]],
  [[[.3,.8],[.24,.7],[.39,.9]],[.65,.8]],
  [[[.25,.25],[.1,.1],[.43,.38]],[.7,.25]],
  [[[.19,.35],[.17,.25],[.22,.45]],[.31,.35]],
];
const results=[];
for(const [i,record] of records.entries()) {
  const {plan}=record;
  const before=baseline(plan), wall=detectDrawingRooms(plan);
  const [inside,outside]=references[i], at=([x,y])=>[x*plan.w,y*plan.d];
  const matches=list=>list.filter(c=>inside.every(p=>pointInRoom(at(p),c.points)) && !pointInRoom(at(outside),c.points)).map(c=>c.id);
  const result={image:record.image,beforeCount:before.length,wallCount:wall.length,partialReference:{inside,outside,before:matches(before),wall:matches(wall)},before,wall};
  results.push(result);
  const name=record.image.split('/').pop().replace(/\.[^.]+$/,'');
  for(const [method,candidates] of [['before',before],['wall',wall]]) {
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-.2 -.2 ${plan.w+.4} ${plan.d+.4}" width="768" height="768"><rect x="-.2" y="-.2" width="${plan.w+.4}" height="${plan.d+.4}" fill="white"/>${plan.walls.map(w=>`<line x1="${w.start[0]}" y1="${w.start[1]}" x2="${w.end[0]}" y2="${w.end[1]}" stroke="#9caeb7" stroke-width="${plan.wallThickness*(w.thicknessRatio??1)}"/>`).join('')}${candidates.map(c=>`<polygon points="${c.points.map(p=>p.join(',')).join(' ')}" fill="#e8b35c" fill-opacity=".08" stroke="#996424" stroke-width=".015"/>`).join('')}${inside.map(p=>`<circle cx="${at(p)[0]}" cy="${at(p)[1]}" r=".06" fill="#16733b"/>`).join('')}<circle cx="${at(outside)[0]}" cy="${at(outside)[1]}" r=".06" fill="#b42318"/></svg>`;
    await writeFile(new URL(`../../docs/room-registration-assets/${name}-${method}.svg`,import.meta.url),svg+'\n');
  }
  console.log(`${record.image}: 部分参照一致 ${matches(before).length} → 壁 ${matches(wall).length}（全図の正解率ではない）`);
}
await writeFile(new URL('../../docs/room-registration-assets/comparison.json',import.meta.url),JSON.stringify(results,null,2)+'\n');
