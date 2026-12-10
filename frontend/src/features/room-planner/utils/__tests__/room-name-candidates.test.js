import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractRoomWords, roomNamesInOutline, roomOcrRegion } from '../room-name-candidates.js';

const square = [[.1,.1],[.5,.1],[.5,.5],[.1,.5]];
const plan = { w: 10, d: 8, floors: [{ points: [[0,0],[10,0],[10,8],[0,8]] }] };
const line = (text, bbox = { x0: 20, y0: 20, x1: 40, y1: 30 }, confidence = 90) => ({ text, bbox, confidence });
const blocks = (...lines) => [{ paragraphs: [{ lines }] }];

test('日本語・全角英字の部屋名だけを抽出し、帖数・寸法・低信頼度・不正範囲を除く', () => {
  const words = extractRoomWords(blocks(line('洋 室 6.5帖'),line('ＬＤＫ 12畳'),line('浴室'),line('4500 mm'),line('和室',undefined,20),line('寝室',{x0:NaN,y0:0,x1:3,y1:3})),100,100);
  assert.deepEqual(words.map(w=>w.name), ['洋室','LDK','浴室']);
  assert.deepEqual(words[0].center,[.3,.25]);
  assert.deepEqual(extractRoomWords(null,100,100), []);
  assert.deepEqual(extractRoomWords(blocks(line('洋室 和室')),100,100), []);
});

test('90度回転した文字位置を原画像へ戻し、隣室の部屋名を混ぜず複数候補と重複を扱う', () => {
  const rotated = extractRoomWords(blocks(line('洋室')),100,100,90);
  assert.deepEqual(rotated[0].center,[.25,.7]);
  assert.deepEqual(extractRoomWords(blocks(line('洋室')),100,100,180)[0].center,[.7,.75]);
  assert.deepEqual(extractRoomWords(blocks(line('洋室')),100,100,270)[0].center,[.75,.3]);
  const words = [{name:'洋室',center:[.3,.3],confidence:80},{name:'洋室',center:[.3,.3],confidence:90},
    {name:'和室',center:[.8,.3],confidence:95},{name:'寝室',center:[.4,.4],confidence:70}];
  assert.deepEqual(roomNamesInOutline(words,square.map(([x,y])=>[x*10,y*8]),plan),['洋室','寝室']);
  assert.deepEqual(roomNamesInOutline(words,[],plan),[]);
});

test('指定した部屋の外接範囲だけを画素へ切り出し、範囲外・小さすぎる指定は全図へ戻す',()=>{
  assert.deepEqual(roomOcrRegion(square,100,200),{x:10,y:20,width:40,height:80});
  const full={x:0,y:0,width:100,height:200};
  for(const points of [[],null,[[0,0],[NaN,.5],[1,1]],[[0,0],[2,0],[2,1]],[[.1,.1],[.11,.1],[.11,.11]]]) {
    assert.deepEqual(roomOcrRegion(points,100,200),full);
  }
});
