import {test}from'node:test';
import assert from'node:assert/strict';
import {paddleRoomWords}from'../paddle-room-words.js';
const item=(text,score=.9,poly=[[10,20],[30,20],[30,40],[10,40]])=>({text,score,poly});
const result=items=>({image:{width:100,height:100},items});
const region={x:10,y:20,width:40,height:60},image={width:100,height:200};
test('Paddleの部屋名と位置を元画像へ戻し、回転・語彙・不正な情報を扱う',()=>{
 const words=paddleRoomWords(result([item('洋室'),item('4500mm'),item('浴室',.1),item('LDK',NaN),item('寝室',.9,[[NaN,0],[1,0],[1,1],[0,1]])]),region,image);
 assert.equal(words.length,1);assert.deepEqual(words[0].center,[.18,.19]);
 assert.deepEqual(paddleRoomWords(result([item('洋室')]),region,image,90)[0].center,[.22,.34]);
 for(const invalid of [null,{}, {image:{width:0,height:100},items:[]}])assert.deepEqual(paddleRoomWords(invalid,region,image),[]);
});
