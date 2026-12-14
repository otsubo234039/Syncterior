import { pointInRoom, roomOcrRegion } from './room-name-candidates.js';

const empty={words:[],busy:false,phase:'idle',message:''};
const validPoints=points=>Array.isArray(points)&&points.length>=3&&points.length<=64&&points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
const hasName=(words,points)=>validPoints(points)&&words.some(word=>pointInRoom(word.center,points));
const merge=(a,b)=>[...a,...b].filter((word,i,all)=>all.findIndex(other=>other.name===word.name&&Math.hypot(other.center[0]-word.center[0],other.center[1]-word.center[1])<.01)===i).slice(0,512);

// 画像の寿命と編集画面の寿命を分ける。全図と選択範囲は同じ1 Workerへ直列に送る。
export function createRoomNameIndex(createEngine){
  let state=empty,image=null,selection=null,engine=null,epoch=0,running=false,enabled=false,visible=true,blocked=false,full=false;
  let fullWords=[],localWords=[],attempted=new Set();const listeners=new Set();
  const publish=update=>{state={...state,...update};for(const listener of listeners)listener();};
  const key=points=>JSON.stringify(Object.values(roomOcrRegion(points,image.pixels.width,image.pixels.height)).map(n=>Math.round(n/8)));
  const canRun=()=>image&&enabled&&visible&&!blocked;
  const needsLocal=()=>{if(!validPoints(selection)||hasName(state.words,selection)||attempted.has(key(selection)))return false;const region=roomOcrRegion(selection,image.pixels.width,image.pixels.height);return region.width*region.height<image.pixels.width*image.pixels.height*.8;};
  const stop=()=>{epoch++;engine?.dispose();engine=null;running=false;};
  const current=version=>version===epoch&&canRun();
  async function pump(){
    if(running||!canRun()||(full&&!needsLocal()))return;
    running=true;const version=epoch;
    publish({busy:true,phase:engine?'recognizing':'preparing',message:''});
    try{
      if(!engine){
        const created=await createEngine();
        if(!current(version)){created.dispose();return;}
        engine=created;await created.initialize();
        if(!current(version))return;
      }
      const local=async()=>{
        if(!needsLocal())return;
        const points=selection.map(point=>[...point]),regionKey=key(points);
        publish({phase:'recognizing'});
        const words=await engine.recognize(image,points);
        if(!current(version))return;
        attempted.add(regionKey);localWords=merge(localWords,words);publish({words:merge(fullWords,localWords)});
      };
      // 初期化中の選択だけを全図の前へ入れる。全図処理中の選び直しでは再起動しない。
      await local();if(!current(version))return;
      if(!full){
        publish({phase:'recognizing'});
        const words=await engine.recognize(image,null);
        if(!current(version))return;
        fullWords=words;full=true;publish({words:merge(fullWords,localWords)});
      }
      await local();if(!current(version))return;
      publish({busy:false,phase:'ready',message:''});
    }catch(error){
      if(!current(version))return;
      engine?.dispose();engine=null;blocked=true;
      publish({busy:false,phase:'error',message:'部屋名候補を読み取れませんでした。'});
    }finally{
      if(version===epoch){running=false;if(canRun()&&full&&needsLocal())void pump();}
    }
  }
  return{
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    getSnapshot:()=>state,
    start(next){
      if(next?.pixels===image?.pixels)return;
      stop();image=next?.pixels?next:null;selection=null;blocked=false;full=false;fullWords=[];localWords=[];attempted=new Set();
      publish({...empty});void pump();
    },
    select(points){
      selection=validPoints(points)?points.map(point=>[...point]):null;
      if(selection){blocked=false;void pump();}
    },
    setEnabled(value){
      if(enabled===value)return;enabled=value;
      if(!value){selection=null;stop();publish({busy:false,phase:full?'ready':image?'paused':'idle'});}else void pump();
    },
    setVisible(value){
      if(visible===value)return;visible=value;
      if(!value){stop();publish({busy:false,phase:full?'ready':image?'paused':'idle'});}else void pump();
    },
    cancel(){stop();blocked=true;publish({busy:false,phase:'cancelled',message:'読み取りを中止しました。'});},
    clear(){stop();image=null;selection=null;blocked=false;full=false;fullWords=[];localWords=[];attempted.clear();publish({...empty});},
    dispose(){stop();image=null;listeners.clear();},
  };
}
