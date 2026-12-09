import { extractRoomWords } from './room-name-candidates.js';

export function paddleRoomWords(result,region,image,rotation=0){
  const width=result?.image?.width,height=result?.image?.height;
  if(![width,height].every(n=>Number.isFinite(n)&&n>0)||!Array.isArray(result.items))return[];
  const lines=result.items.slice(0,1024).flatMap(item=>{
    if(!Array.isArray(item.poly)||item.poly.length!==4||!item.poly.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||!Number.isFinite(item.score)||item.score<0||item.score>1)return[];
    const xs=item.poly.map(p=>p[0]),ys=item.poly.map(p=>p[1]);
    return[{text:item.text,confidence:item.score*100,bbox:{x0:Math.max(0,Math.min(...xs)),y0:Math.max(0,Math.min(...ys)),x1:Math.min(width,Math.max(...xs)),y1:Math.min(height,Math.max(...ys))}}];
  });
  return extractRoomWords([{paragraphs:[{lines}]}],width,height,rotation).map(word=>({...word,center:[(region.x+word.center[0]*region.width)/image.width,(region.y+word.center[1]*region.height)/image.height]}));
}
