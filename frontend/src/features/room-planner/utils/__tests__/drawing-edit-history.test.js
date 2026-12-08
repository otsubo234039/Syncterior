import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordDrawingEdit, withoutSketchEdits, sameSketch } from '../drawing-edit-history.js';

test('確定図面と未確定の点を順番に積み、元の履歴と形状を変更しない',()=>{
  const plan={walls:[]}, points=[[1,1],[2,2]], first={kind:'plan',plan,points:[],manual:false};
  const source=[first], next=recordDrawingEdit(source,{kind:'sketch',plan,points,manual:true,mode:'room'});
  assert.equal(next.length,2);assert.deepEqual(source,[first]);assert.equal(next[1].points,points);assert.equal(next[0].plan,plan);
});

test('登録やツール切替では点の履歴を除き、確定図面のUndoとRedoを残す',()=>{
  const plan={walls:[]}, before=[{kind:'plan',plan,points:[[1,1]],manual:true},{kind:'sketch',plan,points:[[2,2]],manual:true,mode:'room'}];
  const copy=structuredClone(before), next=withoutSketchEdits(before);
  assert.deepEqual(next,[{kind:'plan',plan,points:[],manual:false}]);assert.deepEqual(before,copy);assert.equal(next[0].plan,plan);
  const committed=recordDrawingEdit(next,{kind:'plan',plan:{walls:[{}]},points:[],manual:false});
  assert.equal(committed.length,2);assert.ok(committed.every(entry=>entry.kind==='plan'));
  assert.deepEqual(withoutSketchEdits([]),[]);
});

test('履歴は最新100操作を保ち、同じ点の再適用と実際の移動を区別する',()=>{
  let entries=[];for(let i=0;i<120;i++)entries=recordDrawingEdit(entries,{kind:'sketch',index:i});
  assert.equal(entries.length,100);assert.equal(entries[0].index,20);assert.equal(entries.at(-1).index,119);
  assert.equal(sameSketch([],[]),true);assert.equal(sameSketch([[1,2]],[[1,2]]),true);
  assert.equal(sameSketch([[1,2]],[[1+1e-12,2]]),true);
  assert.equal(sameSketch([[1,2]],[[1,2.01]]),false);assert.equal(sameSketch([[1,2]],[]),false);
});
