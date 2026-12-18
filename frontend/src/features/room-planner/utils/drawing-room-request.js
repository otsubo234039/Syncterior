const failure = '部屋候補を検出できませんでした。手動で範囲を指定できます。';

// 再検出・Undoによる差し替え後は、終了済みWorkerから届く結果を受け取らない。
export function createDrawingRoomRequest(createWorker, publish, timers = globalThis) {
  let active = null;
  const stop = () => {
    const job = active; active = null;
    if (!job) return;
    timers.clearTimeout(job.timer);
    job.worker?.terminate();
  };
  const cancel = () => { stop(); publish({ candidates: [], message: '', busy: false }); };
  const detect = (plan, source) => {
    stop();
    const job = {}; active = job;
    publish({ candidates: [], message: '部屋候補を検出しています…', busy: true, source });
    const finish = (candidates, message) => {
      if (active !== job) return;
      stop(); publish({ candidates, message, busy: false, source });
    };
    try {
      job.worker = createWorker();
      job.worker.onmessage = ({ data }) => {
        if (!Array.isArray(data?.candidates) || data.error) { finish([], failure); return; }
        finish(data.candidates, data.candidates.length ? '候補の輪郭を確認し、選択して修正してください。' : '部屋候補がありません。手動で範囲を指定できます。');
      };
      job.worker.onerror = () => finish([], failure);
      job.worker.onmessageerror = () => finish([], failure);
      job.timer = timers.setTimeout(() => finish([], '検出に時間がかかっています。手動で範囲を指定できます。'), 10000);
      job.worker.postMessage(plan);
    } catch { finish([], failure); }
  };
  return { detect, cancel, stop };
}
