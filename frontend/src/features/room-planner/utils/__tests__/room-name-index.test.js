import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoomNameIndex} from '../room-name-index.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const image=()=>({pixels:{width:100,height:100}});
const left=[[0,0],[.5,0],[.5,1],[0,1]],right=[[.5,0],[1,0],[1,1],[.5,1]];
const a={name:'洋室',center:[.25,.5],confidence:90},b={name:'LDK',center:[.75,.5],confidence:90};
function fixture(){
 const engines=[];const index=createRoomNameIndex(()=>{const init=deferred(),jobs=[];const engine={init,jobs,disposed:0,initialize:()=>init.promise,recognize(image,points){const job={...deferred(),points,image};jobs.push(job);return job.promise;},dispose(){engine.disposed++;}};engines.push(engine);return engine;});
 index.setEnabled(true);return{index,engines};
}
test('輪郭を選ぶ前に全図を先読みし、選び直し・保存相当の同画像通知・3D復帰で結果を再利用する',async()=>{
 const{index,engines}=fixture(),source=image();index.start(source);await tick();assert.equal(engines.length,1);assert.equal(index.getSnapshot().phase,'preparing');
 engines[0].init.resolve();await tick();assert.equal(engines[0].jobs[0].points,null);
 engines[0].jobs[0].resolve([a,b]);await tick();assert.equal(index.getSnapshot().phase,'ready');
 index.select(left);index.select(right);index.start({...source});await tick();assert.equal(engines[0].jobs.length,1);
 index.setEnabled(false);assert.equal(engines[0].disposed,1);index.setEnabled(true);await tick();assert.equal(engines.length,1);assert.deepEqual(index.getSnapshot().words,[a,b]);index.dispose();
});
test('初期化中の最新の選択を優先し、全図中の選び直しは実行中の認識を共有する',async()=>{
 const{index,engines}=fixture();index.start(image());index.select(right);index.select(left);await tick();engines[0].init.resolve();await tick();
 assert.deepEqual(engines[0].jobs[0].points,left);engines[0].jobs[0].resolve([a]);await tick();assert.deepEqual(index.getSnapshot().words,[a]);assert.equal(index.getSnapshot().busy,true);
 assert.equal(engines[0].jobs[1].points,null);index.select(right);await tick();assert.equal(engines[0].jobs.length,2);
 engines[0].jobs[1].resolve([a,b]);await tick();assert.deepEqual(index.getSnapshot().words,[a,b]);assert.equal(index.getSnapshot().busy,false);index.dispose();
});
test('差し替え前の初期化と認識の遅延結果を適用せず、消去で画像の索引を破棄する',async()=>{
 const{index,engines}=fixture();index.start(image());await tick();const old=engines[0];index.start(image());await tick();old.init.resolve();await tick();assert.equal(old.jobs.length,0);assert.equal(old.disposed,1);
 const current=engines[1];current.init.resolve();await tick();index.clear();current.jobs[0].resolve([a]);await tick();assert.deepEqual(index.getSnapshot().words,[]);assert.equal(index.getSnapshot().phase,'idle');index.dispose();
});
test('空の候補を繰り返し認識せず、細かな頂点移動と不正な点でジョブを増やさない',async()=>{
 const{index,engines}=fixture();index.start(image());await tick();engines[0].init.resolve();await tick();engines[0].jobs[0].resolve([]);await tick();
 index.select(left);await tick();engines[0].jobs[1].resolve([]);await tick();assert.equal(index.getSnapshot().busy,false);
 index.select(left);index.select(left.map(([x,y])=>[x+.001,y]));index.select([[0,0],[NaN,0],[1,1]]);await tick();assert.equal(engines[0].jobs.length,2);index.dispose();
});
test('中止・非表示中の古い結果を拒否し、再開時に同じ画像の全図を完了できる',async()=>{
 const{index,engines}=fixture();index.start(image());await tick();engines[0].init.resolve();await tick();index.cancel();engines[0].jobs[0].resolve([a]);await tick();assert.equal(index.getSnapshot().phase,'cancelled');assert.deepEqual(index.getSnapshot().words,[]);
 index.select(left);await tick();assert.equal(engines.length,2);index.setVisible(false);engines[1].init.resolve();await tick();assert.equal(engines[1].jobs.length,0);
 index.setVisible(true);await tick();engines[2].init.resolve();await tick();engines[2].jobs[0].resolve([a]);await tick();engines[2].jobs[1].resolve([a,b]);await tick();assert.deepEqual(index.getSnapshot().words,[a,b]);index.dispose();
});
test('非同期のエンジン作成中に取り消しても、後着したエンジンを必ず終了する',async()=>{
 const result=deferred();let ended=0;const index=createRoomNameIndex(()=>result.promise);index.setEnabled(true);index.start(image());index.cancel();result.resolve({dispose(){ended++;},initialize(){throw Error('呼ばれない');}});await tick();assert.equal(ended,1);assert.equal(index.getSnapshot().busy,false);index.dispose();
});
test('エンジン失敗は手入力を妨げない状態へ戻し、自動で再試行を繰り返さない',async()=>{
 let calls=0;const index=createRoomNameIndex(()=>{calls++;throw Error('offline');});index.setEnabled(true);index.start(image());await tick();assert.equal(index.getSnapshot().phase,'error');assert.equal(index.getSnapshot().busy,false);index.select(null);await tick();assert.equal(calls,1);index.dispose();
});
