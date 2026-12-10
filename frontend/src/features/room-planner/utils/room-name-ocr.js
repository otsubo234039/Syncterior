import { urls } from 'virtual:room-name-ocr-assets';
import pipeline from '../data/room-name-ocr-pipeline.json';
import { createPaddleOcrEngine } from './paddle-ocr-engine.js';
import { createPaddleWorkerClient } from './paddle-worker-client.js';

export function createRoomNameOcrEngine(){
  return createPaddleOcrEngine({urls,createSdk:options=>createPaddleWorkerClient(options,pipeline)});
}
