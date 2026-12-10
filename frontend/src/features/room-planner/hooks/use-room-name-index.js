import { useEffect,useState,useSyncExternalStore } from 'react';
import { createRoomNameIndex } from '../utils/room-name-index';

export function useRoomNameIndex(enabled){
  const [index]=useState(()=>createRoomNameIndex(async()=>{
    const { createRoomNameOcrEngine }=await import('../utils/room-name-ocr.js');
    return createRoomNameOcrEngine();
  }));
  const state=useSyncExternalStore(index.subscribe,index.getSnapshot);
  useEffect(()=>{index.setEnabled(enabled);},[enabled,index]);
  useEffect(()=>{
    const visibility=()=>index.setVisible(!document.hidden);
    document.addEventListener('visibilitychange',visibility);visibility();
    return()=>{document.removeEventListener('visibilitychange',visibility);index.dispose();};
  },[index]);
  return {...state,start:index.start,select:index.select,cancel:index.cancel,clear:index.clear};
}
