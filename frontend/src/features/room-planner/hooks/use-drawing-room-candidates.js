import { useEffect, useRef, useState } from 'react';

export function useDrawingRoomCandidates(plan, enabled = false) {
  const [state,setState] = useState({ candidates: [], message: '', busy: false });
  const active = useRef(null);
  const source = JSON.stringify([plan.w,plan.d,plan.walls,plan.floors,plan.annotations?.rooms]);
  const latestSource = useRef(source); latestSource.current = source;
  const stop = () => {
    const job=active.current; active.current=null;
    if(job) { clearTimeout(job.timer);job.worker.terminate(); }
  };
  const cancel = () => { stop();setState({ candidates: [], message: '', busy: false }); };
  useEffect(() => { if (enabled) detect(); else cancel(); return stop; }, [source, enabled]);
  const detect = () => {
    stop();
    setState({ candidates: [], message: '部屋候補を検出しています…', busy: true, source });
    try {
      const worker=new Worker(new URL('../utils/drawing-room-worker.js',import.meta.url),{type:'module'});
      const job={worker};active.current=job;
      const finish = (candidates,message) => {
        if(active.current!==job || latestSource.current!==source) return;
        stop();setState({candidates,message,busy:false,source});
      };
      worker.onmessage=({data})=>finish(data.candidates ?? [],data.error || (data.candidates.length ? '候補の輪郭を確認し、選択して修正してください。' : '部屋候補がありません。手動で範囲を指定できます。'));
      worker.onerror=()=>finish([],'部屋候補を検出できませんでした。手動で範囲を指定できます。');
      job.timer=setTimeout(()=>finish([],'検出に時間がかかっています。手動で範囲を指定できます。'),10000);
      worker.postMessage(plan);
    } catch { stop();setState({candidates:[],message:'部屋候補を検出できませんでした。手動で範囲を指定できます。',busy:false,source}); }
  };
  return { ...(state.source===source ? state : {candidates:[],message:'',busy:false}), detect, cancel };
}
