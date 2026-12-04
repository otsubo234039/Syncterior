import { isRoomOutline, roomLabelPoint } from './drawing-annotations.js';
import { polygonArea } from './floor-plan.js';
import { polygonContained } from './floor-plan-furniture.js';

const EPS = 1e-6;
const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
const at = (a,v,t) => [a[0]+v[0]*t,a[1]+v[1]*t];
const distance = (a,b) => Math.hypot(...sub(a,b));

// 壁心の線分を交点で分割し、有向辺の角度順に有界面をたどる。
// 開口は元の壁心で閉じる。欠けは孤立端から前方1.2m以内の壁までだけ仮補完する。
export function detectDrawingRooms(plan) {
  if (!plan || !Array.isArray(plan.walls) || plan.walls.length > 2000) return [];
  const segments = plan.walls.filter(w => [w.start,w.end].every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) && distance(w.start,w.end) >= .02)
    .map(w => [w.start.slice(),w.end.slice()]);
  const originals = segments.slice();
  for (const [index, segment] of originals.entries()) for (const side of [0,1]) {
    const a = segment[side], v = sub(a,segment[1-side]), length = Math.hypot(...v), direction = v.map(n => n/length);
    let nearest = null, extension = null, best = 1.2 + EPS, connected = false;
    for (const [j,[b,c]] of originals.entries()) {
      if (j === index) continue;
      const edge = sub(c,b), delta = sub(b,a), denominator = cross(direction,edge);
      const projection = ((a[0]-b[0])*edge[0]+(a[1]-b[1])*edge[1])/(edge[0]**2+edge[1]**2);
      if (projection >= -EPS && projection <= 1+EPS && distance(a,at(b,edge,projection)) < EPS) connected = true;
      if (Math.abs(denominator) > EPS) {
        const t = cross(delta,edge)/denominator, u = cross(delta,direction)/denominator;
        const overhang = Math.max(0,-u,u-1) * Math.hypot(...edge);
        if (t > EPS && t < best && overhang <= 1.2 && Math.abs(denominator) > Math.hypot(...edge) * .1) {
          best=t; nearest=at(a,direction,t); extension=u<0 ? b : u>1 ? c : null;
        }
      } else if (Math.abs(cross(delta,direction)) < EPS) {
        for (const p of [b,c]) {
          const t = sub(p,a).reduce((sum,n,k) => sum+n*direction[k],0);
          if (t > EPS && t < best) { best=t; nearest=p; extension=null; }
        }
      }
    }
    if (!connected && nearest) {
      segments.push([a,nearest]);
      if (extension) segments.push([extension,nearest]);
    }
  }
  const cuts = segments.map(() => [0,1]);
  for (let i=0;i<segments.length;i++) for (let j=i+1;j<segments.length;j++) {
    const [a,b]=segments[i], [c,d]=segments[j], v=sub(b,a), w=sub(d,c), delta=sub(c,a), den=cross(v,w);
    if (Math.abs(den)>EPS) {
      const t=cross(delta,w)/den, u=cross(delta,v)/den;
      if (t>=-EPS && t<=1+EPS && u>=-EPS && u<=1+EPS) { cuts[i].push(Math.max(0,Math.min(1,t))); cuts[j].push(Math.max(0,Math.min(1,u))); }
    } else if (Math.abs(cross(delta,v))<EPS) {
      for (const [k,points,origin,vector] of [[i,[c,d],a,v],[j,[a,b],c,w]]) for (const p of points) {
        const t=sub(p,origin).reduce((sum,n,axis)=>sum+n*vector[axis],0)/(vector[0]**2+vector[1]**2);
        if(t>0 && t<1) cuts[k].push(t);
      }
    }
  }
  const nodes=new Map(), edges=new Map();
  const key=p=>p.map(n=>Math.round(n/EPS)).join(',');
  segments.forEach(([a,b],i)=>{
    const values=[...new Set(cuts[i])].sort((a,b)=>a-b), v=sub(b,a);
    for(let k=1;k<values.length;k++) {
      const p=at(a,v,values[k-1]), q=at(a,v,values[k]), x=key(p), y=key(q);
      if(x===y || distance(p,q)<EPS) continue;
      nodes.set(x,p); nodes.set(y,q);
      if(!edges.has(x)) edges.set(x,new Set()); if(!edges.has(y)) edges.set(y,new Set());
      edges.get(x).add(y); edges.get(y).add(x);
    }
  });
  const ordered=new Map([...edges].map(([a,neighbors])=>[a,[...neighbors].sort((b,c)=>
    Math.atan2(nodes.get(b)[1]-nodes.get(a)[1],nodes.get(b)[0]-nodes.get(a)[0])-
    Math.atan2(nodes.get(c)[1]-nodes.get(a)[1],nodes.get(c)[0]-nodes.get(a)[0]))]));
  const visited=new Set(), polygons=[];
  for(const [start,neighbors] of ordered) for(const end of neighbors) {
    if(visited.has(`${start}/${end}`)) continue;
    let a=start,b=end; const points=[];
    do {
      const id=`${a}/${b}`;
      if(visited.has(id)) break;
      visited.add(id); points.push(nodes.get(a));
      const next=ordered.get(b), c=next[(next.indexOf(a)+next.length-1)%next.length]; a=b;b=c;
    } while(a!==start || b!==end);
    // 同一直線上の中間点と、行き止まりへの往復を除く。
    let changed=true;
    while(changed && points.length>=3) {
      changed=false;
      for(let i=0;i<points.length;i++) {
        const p=points[(i+points.length-1)%points.length],q=points[i],r=points[(i+1)%points.length];
        if(Math.abs(cross(sub(q,p),sub(r,q)))<EPS) { points.splice(i,1);changed=true;break; }
      }
    }
    const signed=points.reduce((sum,p,i)=>sum+cross(p,points[(i+1)%points.length]),0)/2;
    if(signed>=.25 && points.length<=64 && isRoomOutline(plan,points)
      && plan.floors.some(f=>polygonContained(points,f.points))) polygons.push(points);
  }
  // 穴を持つ輪郭は現行の注釈モデルで表現できないため、内側の部屋だけを候補にする。
  return polygons.filter(p=>!polygons.some(q=>p!==q && polygonArea(q)<polygonArea(p)-EPS && polygonContained(q,p)))
    .sort((a,b)=>polygonArea(b)-polygonArea(a)).slice(0,100).map((points,index)=>({id:`candidate-${index}`,points,area:polygonArea(points),label:roomLabelPoint(points)}));
}
