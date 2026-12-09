import { detectDrawingRooms } from './drawing-room-candidates.js';
self.onmessage = ({ data }) => {
  try { self.postMessage({ candidates: detectDrawingRooms(data) }); }
  catch { self.postMessage({ error: '部屋候補を検出できませんでした。手動で範囲を指定できます。' }); }
};
