// 手動比較専用。通常CIのテストへ混ぜない。
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { detectDrawingRooms } from '../../src/features/room-planner/utils/drawing-room-candidates.js';
import { polygonArea } from '../../src/features/room-planner/utils/floor-plan.js';
import { isRoomOutline } from '../../src/features/room-planner/utils/drawing-annotations.js';
const require=createRequire(import.meta.url), cv=require('@techstark/opencv-js');
if(!cv.Mat) await new Promise(resolve=>cv.then(()=>resolve()));
const source=await readFile(new URL('../../src/features/room-planner/utils/opencv-worker.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(source.slice(0,source.indexOf('self.onmessage')),context);
const input=new URL('../../docs/drawing-room-candidate-assets/contours.json',import.meta.url);
const records=JSON.parse(await readFile(input,'utf8'));
const makePlan=points=>({w:8,d:6,wallThickness:.12,floors:[{points:[[0,0],[8,0],[8,6],[0,6]]}],
  walls:points.map((start,i)=>({start,end:points[(i+1)%points.length],openings:[]}))});
const closed=makePlan([[.5,.5],[7.5,.5],[7.5,5.5],[.5,5.5]]);
const adjacent=structuredClone(closed);adjacent.walls.push({start:[4,.5],end:[4,5.5],openings:[{kind:'door',offset:2,width:1}]});
const gap=structuredClone(closed);gap.walls.splice(0,1,{start:[.5,.5],end:[3,.5]},{start:[4,.5],end:[7.5,.5]});
records.push(...[
  ['synthetic-closed',closed],['synthetic-adjacent',adjacent],['synthetic-gap',gap],
  ['synthetic-l',makePlan([[.5,.5],[6,.5],[6,2],[2,2],[2,5.5],[.5,5.5]])],
  ['synthetic-diagonal',makePlan([[1,1],[7,1],[5,5],[1,5]])],
  ['synthetic-empty',{...closed,walls:[]}],
].map(([image,plan])=>({image,plan})));
const results=[];
for(const record of records) {
  const plan=record.plan;
  if(!plan) throw Error('比較用planがありません。先に実画像6枚のE2Eを実行して輪郭比較の添付を保存してください。');
  const scale=752/Math.max(plan.w,plan.d), padding=8;
  const width=Math.ceil(plan.w*scale)+padding*2,height=Math.ceil(plan.d*scale)+padding*2;
  const resources=[],own=mat=>{resources.push(mat);return mat;};
  try {
    const mask=own(cv.Mat.zeros(height,width,cv.CV_8UC1)),lines=[],lineWidths=[];
    for(const wall of plan.walls) {
      const a=wall.start.map(n=>n*scale+padding),b=wall.end.map(n=>n*scale+padding);
      const thickness=Math.max(1,plan.wallThickness*(wall.thicknessRatio??1)*scale);
      lines.push(...a,...b);lineWidths.push(thickness);
      cv.line(mask,new cv.Point(...a.map(Math.round)),new cv.Point(...b.map(Math.round)),new cv.Scalar(255),Math.round(thickness));
    }
    const raw=context.findRoomCandidates(cv,mask,width,height,plan.wallThickness*scale,lines,lineWidths,own);
    const wallMask=structuredClone(raw).map(points=>points.map(([x,y])=>[(x*width-padding)/scale,(y*height-padding)/scale]))
      .filter(points=>isRoomOutline(plan,points));
    const graph=detectDrawingRooms(plan).map(c=>c.points);
    results.push({image:record.image,wallMask,graph,wallMaskAreas:wallMask.map(polygonArea),graphAreas:graph.map(polygonArea)});
    for(const [method,polygons] of [['wall-mask',wallMask],['wall-graph',graph]]) {
      const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-.2 -.2 ${plan.w+.4} ${plan.d+.4}" width="768" height="768"><rect x="-.2" y="-.2" width="${plan.w+.4}" height="${plan.d+.4}" fill="white"/>${plan.walls.map(w=>`<line x1="${w.start[0]}" y1="${w.start[1]}" x2="${w.end[0]}" y2="${w.end[1]}" stroke="#91a3aa" stroke-width="${plan.wallThickness*(w.thicknessRatio??1)}"/>`).join('')}${polygons.map(points=>`<polygon points="${points.map(p=>p.join(',')).join(' ')}" fill="#e8b35c" fill-opacity=".08" stroke="#996424" stroke-width=".015"/>`).join('')}</svg>`;
      const name=record.image.split('/').pop().replace(/\.[^.]+$/,'');
      await writeFile(new URL(`../../docs/drawing-room-candidate-assets/${name}-${method}.svg`,import.meta.url),svg+'\n');
    }

    console.log(`${record.image}: 同じ壁のマスク ${wallMask.length} / 接続 ${graph.length}`);
  } finally { for(const mat of resources.reverse()) mat.delete(); }
}
await writeFile(new URL('../../docs/drawing-room-candidate-assets/wall-method-comparison.json',import.meta.url),JSON.stringify(results,null,2)+'\n');
