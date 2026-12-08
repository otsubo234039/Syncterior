import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import japaneseUrl from '@tesseract.js-data/jpn/4.0.0_best_int/jpn.traineddata.gz?url';
import { recognizeRoomNamesJob } from './room-name-ocr-job.js';

export function recognizeRoomNames(image, signal, points) {
  return recognizeRoomNamesJob(image, signal, { workerUrl, coreUrl, japaneseUrl, points });
}
