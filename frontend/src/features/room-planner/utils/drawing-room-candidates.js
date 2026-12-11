import { isRoomOutline, roomLabelPoint } from './drawing-annotations.js';
import { polygonArea } from './floor-plan.js';
import { polygonContained } from './floor-plan-furniture.js';

const EPS = 1e-6;
const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
const at = (a,v,t) => [a[0]+v[0]*t,a[1]+v[1]*t];
const distance = (a,b) => Math.hypot(...sub(a,b));

// 辺の接触だけなら隣室として残す。凹形も外接矩形では判定しない。
function interiorsOverlap(a, b) {
  const inside = (p, ring) => {
    let result = false;
    for (let i=0;i<ring.length;i++) {
      const q=ring[i], r=ring[(i+1)%ring.length], edge=sub(r,q), delta=sub(p,q);
      if (Math.abs(cross(edge,delta))<EPS && delta[0]*edge[0]+delta[1]*edge[1]>=-EPS
        && delta[0]*edge[0]+delta[1]*edge[1]<=edge[0]**2+edge[1]**2+EPS) return false;
      if ((q[1]>p[1])!==(r[1]>p[1]) && p[0]<(r[0]-q[0])*(p[1]-q[1])/(r[1]-q[1])+q[0]) result=!result;
    }
    return result;
  };
  if (polygonContained(a,b) || polygonContained(b,a)) return true;
  for (const [ring,other] of [[a,b],[b,a]]) for (let i=0;i<ring.length;i++) {
    const p=ring[i], q=ring[(i+1)%ring.length];
    if (inside(p,other) || inside([(p[0]+q[0])/2,(p[1]+q[1])/2],other)) return true;
    for (let j=0;j<other.length;j++) {
      const r=other[j], s=other[(j+1)%other.length];
      const c1=cross(sub(q,p),sub(r,p)), c2=cross(sub(q,p),sub(s,p));
      const c3=cross(sub(s,r),sub(p,r)), c4=cross(sub(s,r),sub(q,r));
      if (c1*c2 < -EPS*EPS && c3*c4 < -EPS*EPS) return true;
    }
  }
  return false;
}

// 壁心の線分を交点で分割し、有向辺の角度順に有界面をたどる。
// 開口は元の壁心で閉じる。孤立端の前方1.2m、同一直線で向き合う壁端は
// 引き戸などの広い開口も考慮し2.4mまで、候補内だけで補完する。
export function detectDrawingRooms(plan) {
  if (!plan || !Array.isArray(plan.walls) || plan.walls.length > 2000) return [];
  const walls = plan.walls.filter(w => [w.start,w.end].every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) && distance(w.start,w.end) >= .02);
  const segments = walls.map(w => [w.start.slice(),w.end.slice()]);
  const originals = segments.slice();
  // 画像抽出や手編集で同じ壁の中心線が重なりながらずれる場合がある。
  // 約3度以内の平行な壁の端を、両方の壁厚の半分以内で相手の線分へ接続する。
  // 壁端の前方延長とは分け、実際に重なる区間だけを候補用のグラフで補う。
  for (const [i,[a,b]] of originals.entries()) for (const p of [a,b]) {
    let nearest = null, best = Infinity;
    for (const [j,[c,d]] of originals.entries()) {
      if (i === j) continue;
      const v = sub(b,a), edge = sub(d,c), length = Math.hypot(...edge);
      if (Math.abs(cross(v,edge)) > Math.hypot(...v) * length * .05) continue;
      const tolerance = Math.min(.15, (plan.wallThickness ?? .1)
        * Math.min(walls[i].thicknessRatio ?? 1, walls[j].thicknessRatio ?? 1) / 2);
      const t = sub(p,c).reduce((sum,n,k) => sum+n*edge[k],0) / (length*length);
      if (t < 0 || t > 1) continue;
      const q = at(c,edge,t), gap = distance(p,q);
      if (gap > EPS && gap <= tolerance && gap < best) { nearest=q; best=gap; }
    }
    if (nearest) segments.push([p,nearest]);
  }
  for (const [index, segment] of originals.entries()) for (const side of [0,1]) {
    const a = segment[side], v = sub(a,segment[1-side]), length = Math.hypot(...v), direction = v.map(n => n/length);
    let nearest = null, extension = null, best = 2.4 + EPS, connected = false;
    for (const [j,[b,c]] of originals.entries()) {
      if (j === index) continue;
      const edge = sub(c,b), delta = sub(b,a), denominator = cross(direction,edge);
      const projection = ((a[0]-b[0])*edge[0]+(a[1]-b[1])*edge[1])/(edge[0]**2+edge[1]**2);
      if (projection >= -EPS && projection <= 1+EPS && distance(a,at(b,edge,projection)) < EPS) connected = true;
      if (Math.abs(denominator) > Math.hypot(...edge) * .05) {
        const t = cross(delta,edge)/denominator, u = cross(delta,direction)/denominator;
        const overhang = Math.max(0,-u,u-1) * Math.hypot(...edge);
        if (t > EPS && t <= 1.2 + EPS && t < best && overhang <= 1.2 && Math.abs(denominator) > Math.hypot(...edge) * .1) {
          best=t; nearest=at(a,direction,t); extension=u<0 ? b : u>1 ? c : null;
        }
      } else {
        const tolerance = Math.min(.15, (plan.wallThickness ?? .1) * Math.min(walls[index].thicknessRatio ?? 1, walls[j].thicknessRatio ?? 1) / 2);
        for (const [p, back] of [[b,c],[c,b]]) {
          const offset = sub(p,a), t = offset.reduce((sum,n,k) => sum+n*direction[k],0);
          const facing = sub(back,p).reduce((sum,n,k) => sum+n*direction[k],0) > EPS;
          if (facing && Math.abs(cross(offset,direction)) <= tolerance && t > EPS && t < best) { best=t; nearest=p; extension=null; }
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
    // 同一直線上の中間点、行き止まりへの往復、交点のずれで生じた
    // 注釈の最小辺長0.02m未満の辺を除く。簡略化後も床内・自己交差を検証する。
    let changed=true;
    while(changed && points.length>=3) {
      changed=false;
      for(let i=0;i<points.length;i++) {
        const p=points[(i+points.length-1)%points.length],q=points[i],r=points[(i+1)%points.length];
        if(distance(q,r)<.02 || Math.abs(cross(sub(q,p),sub(r,q)))<EPS) { points.splice(i,1);changed=true;break; }
      }
    }
    const signed=points.reduce((sum,p,i)=>sum+cross(p,points[(i+1)%points.length]),0)/2;
    if(signed>=.25 && points.length<=64 && isRoomOutline(plan,points)
      && plan.floors.some(f=>polygonContained(points,f.points))) polygons.push(points);
  }
  // 穴を持つ輪郭は現行の注釈モデルで表現できないため、内側の部屋だけを候補にする。
  return polygons.filter(p=>!polygons.some(q=>p!==q && polygonArea(q)<polygonArea(p)-EPS && polygonContained(q,p)))
    .filter(points=>!(plan.annotations?.rooms ?? []).some(room=>interiorsOverlap(points,room.points)))
    .sort((a,b)=>polygonArea(b)-polygonArea(a)).slice(0,100).map((points,index)=>({id:`candidate-${index}`,points,area:polygonArea(points),label:roomLabelPoint(points)}));
}
