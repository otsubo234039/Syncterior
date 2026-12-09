// PaddleOCR.js 0.4.2の固定Workerプロトコルへの接続。
// SDK本体を画面側へimportせず、OpenCV/ORTの二重読み込みを避ける。
export function createPaddleWorkerClient(options,pipeline){
  let worker=null,disposed=false,sequence=0,initializing=null;const pending=new Map();
  const abort=()=>new DOMException('文字認識を中止しました。','AbortError');
  const rejectAll=error=>{for(const job of pending.values())job.reject(error);pending.clear();};
  function send(type,payload,transfer=[]){
    return new Promise((resolve,reject)=>{
      if(disposed){reject(abort());return;}
      if(!worker){
        worker=options.worker.createWorker();
        worker.onmessage=({data})=>{
          if(data?.kind!=='worker-transport-response')return;
          const job=pending.get(data.requestId);if(!job)return;pending.delete(data.requestId);
          if(data.status==='success')job.resolve(data.payload);else job.reject(new Error('文字認識のWorkerが失敗しました。'));
        };
        worker.onerror=()=>rejectAll(new Error('文字認識のWorkerを起動できませんでした。'));
      }
      const requestId=++sequence;pending.set(requestId,{resolve,reject});
      try{worker.postMessage({kind:'worker-transport-request',requestId,type,payload},transfer);}
      catch(error){pending.delete(requestId);reject(error);}
    });
  }
  const initialize=()=>initializing??=send('init',{options:{
    pipelineConfig:{...pipeline,assets:{det:options.textDetectionModelAsset,rec:options.textRecognitionModelAsset}},
    ortOptions:{...options.ortOptions,simd:true,disableWasmProxy:true},
  }});
  return{initialize,
    async predict(canvas){
      await initialize();if(disposed)throw abort();
      const bitmap=await createImageBitmap(canvas);
      try{return await send('predict',{sources:[{kind:'imageBitmap',imageBitmap:bitmap}],params:{}},[bitmap]);}
      finally{bitmap.close();}
    },
    dispose(){if(disposed)return;disposed=true;worker?.terminate();worker=null;rejectAll(abort());},
  };
}
