// SDKのWorker境界だけを観測する。通常の認識テストは実際のWASMとモデルを使う。
export async function trackRoomNameOcr(page,{hold=false}={}){
  await page.addInitScript(hold=>{
    const Native=window.Worker;window.__roomOcr={workers:[],calls:[],results:[],hold};
    window.Worker=class extends Native{
      constructor(url,options){
        super(url,options);this.__roomName=String(url).includes('room-name-worker.js');this.__requests=new Map();
        if(this.__roomName){window.__roomOcr.workers.push(this);this.addEventListener('message',({data})=>{
          if(data.kind==='worker-transport-response'&&data.status==='success')window.__roomOcr.results.push({type:this.__requests.get(data.requestId),data:data.payload});
        });}
      }
      postMessage(data,transfer){
        if(this.__roomName){this.__requests.set(data.requestId,data.type);window.__roomOcr.calls.push({worker:this,type:data.type,message:data});if(window.__roomOcr.hold)return;}
        super.postMessage(data,transfer);
      }
      terminate(){this.__ended=true;super.terminate();}
    };
  },hold);
}
export const ocrCalls=(page,type)=>page.evaluate(type=>window.__roomOcr.calls.filter(call=>call.type===type).length,type);
export async function replyRoomNameOcr(page,type,{index=0,words=[]}={}){
  await page.evaluate(({type,index,words})=>{
    const call=window.__roomOcr.calls.filter(call=>call.type===type)[index];if(!call)throw Error('OCR要求がありません');
    const bitmap=call.message.payload?.sources?.[0]?.imageBitmap;
    const payload=type==='init'?{summary:{},modelConfig:{}}:[{image:{width:bitmap.width,height:bitmap.height},items:words.map(({name,x,y})=>({text:name,score:.95,poly:[[x-.025,y-.025],[x+.025,y-.025],[x+.025,y+.025],[x-.025,y+.025]].map(([a,b])=>[a*bitmap.width,b*bitmap.height])}))}];
    call.worker.dispatchEvent(new MessageEvent('message',{data:{kind:'worker-transport-response',requestId:call.message.requestId,status:'success',payload}}));
    bitmap?.close();
  },{type,index,words});
}
