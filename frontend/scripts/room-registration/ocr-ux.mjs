// 手動実験。SDKは/tmp等へ別途導入し、--packagesで指定する。
import { readFile,writeFile,open,unlink,mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname,join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),require=createRequire(join(root,'package.json'));
const {createServer}=await import(require.resolve('vite')),{chromium}=require('@playwright/test');
const directory=resolve(process.argv.find(arg=>arg.startsWith('--packages='))?.slice(11)??'/tmp/syncterior-ocr-ux');
const lock=join(root,'.playwright-run.lock');
for(let attempt=0;attempt<2;attempt++){
  try{const handle=await open(lock,'wx');await handle.writeFile(String(process.pid));await handle.close();break;}
  catch(error){if(error.code!=='EEXIST')throw error;const pid=Number(await readFile(lock,'utf8'));try{process.kill(pid,0);}catch(check){if(check.code==='ESRCH'){await unlink(lock);continue;}}throw Error('E2Eまたは比較が実行中です。');}
}
let browser,server;
const priority=process.argv.includes('--priority'),v6Variants=process.argv.includes('--v6-variants'),lifecycle=process.argv.includes('--lifecycle'),extended=process.argv.includes('--extended'),followup=priority||v6Variants||lifecycle||extended||process.argv.includes('--paddle-only');
const output=join(root,'docs/room-registration-assets/ocr-ux-trials.json');
const references=[
  ['monochrome.jpg',335,448,[90,95,181,179],'トイレ'],['monochrome.jpg',335,448,[91,244,179,377],'洋室'],
  ['monochrome.jpg',335,448,[182,124,310,377],'LDK'],['monochrome.jpg',335,448,[9,25,89,88],'玄関'],
  ['colored.jpg',554,554,[135,35,276,179],'洋室'],['colored.jpg',554,554,[337,29,414,120],'浴室'],
  ['colored.jpg',554,554,[329,238,362,317],'収納'],['colored.jpg',554,554,[134,213,310,459],'LDK'],
  ['textured.jpg',434,434,[94,165,172,258],'子供室'],['textured.jpg',434,434,[94,288,211,408],'寝室'],
  ['textured.jpg',434,434,[216,106,271,161],'洗面室'],['textured.jpg',434,434,[214,197,336,411],'LDK'],
  ['dark-background.jpg',386,518,[18,30,191,418],'LDK'],['dark-background.jpg',386,518,[194,155,369,291],'寝室'],
].map(([file,w,h,[l,t,r,b],name])=>({file,name,points:[[l/w,t/h],[r/w,t/h],[r/w,b/h],[l/w,b/h]]}));
const previous=followup?JSON.parse(await readFile(output,'utf8')):null;
const runs=previous?.runs??[],sources=previous?.sources??[],errors=previous?.errors??[];
function namesIn(words,points){return[...new Set(words.filter(word=>points.reduce((inside,p,i)=>{const q=points[(i+1)%points.length],[x,y]=word.center;return(p[1]>y)!==(q[1]>y)&&x<(q[0]-p[0])*(y-p[1])/(q[1]-p[1])+p[0]?!inside:inside;},false)).map(word=>word.name))];}
async function save(){await writeFile(output,JSON.stringify({date:'2026-12-08',environment:{browser:browser?.version(),platform:process.platform,arch:process.arch,note:'Codespaces; local asset server; no mobile hardware or controlled-network measurements.'},sdk:'0.4.2',ort:'1.24.3',backend:'wasm',threads:1,references,sources,runs,errors},null,2)+'\n');}
try{
  await mkdir(join(directory,'models'),{recursive:true});
  for(const kind of ['det','rec']){
    const path=join(directory,'models',kind+'.tar');
    try{await readFile(path);}catch{const url=`https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_${kind}_onnx_infer.tar`;const response=await fetch(url);if(!response.ok)throw Error('Model HTTP '+response.status);await writeFile(path,new Uint8Array(await response.arrayBuffer()));}
    sources.push({kind,bytes:(await readFile(path)).length});
  }
  server=await createServer({configFile:false,root,resolve:{alias:{'@paddleocr/paddleocr-js':join(directory,'node_modules/@paddleocr/paddleocr-js/dist/index.mjs')}},optimizeDeps:{include:['@paddleocr/paddleocr-js']},server:{host:'127.0.0.1',port:4199,strictPort:true,fs:{allow:[root,directory]}},plugins:[{name:'ux-assets',configureServer(server){server.middlewares.use(async(req,res,next)=>{
    const path=new URL(req.url,'http://localhost').pathname;let file,type='application/octet-stream';
    if(path==='/ocr-ux.html'){res.setHeader('Content-Type','text/html');res.end('<input aria-label="部屋名"><button>登録</button><script type="module" src="/scripts/room-registration/ocr-ux-browser.js"></script>');return;}
    if(path==='/ux-paddle-worker.js'){file=join(directory,'node_modules/@paddleocr/paddleocr-js/dist/assets/worker-entry-C9UNuyOJ.js');type='text/javascript';}
    if(path.startsWith('/ux-images/'))file=join(root,'e2e/fixtures/floor-plans',path.slice(11));
    if(path.startsWith('/ux-models/'))file=join(directory,'models',path.slice(11));
    if(path.startsWith('/ux-ort/')){file=join(directory,'node_modules/onnxruntime-web/dist',path.slice(8));if(file.endsWith('.mjs'))type='text/javascript';if(file.endsWith('.wasm'))type='application/wasm';}
    if(!file)return next();try{res.setHeader('Content-Type',type);res.end(await readFile(file));}catch{res.statusCode=404;res.end();}
  });}}]});
  await server.listen();browser=await chromium.launch({headless:true});
  async function pageFor(){const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto('http://127.0.0.1:4199/ocr-ux.html');await page.waitForFunction(()=>window.ready);return page;}
  const page=await pageFor();
  if(!followup){
  for(const ref of references){const result=await page.evaluate(ref=>window.run({engine:'current',...ref}),ref);runs.push({phase:'current-crop',file:ref.file,name:ref.name,names:namesIn(result.words,ref.points),...result});console.log('current',ref.file,ref.name,Math.round(result.ms),runs.at(-1).names);await save();}
  const initMs=await page.evaluate(()=>window.prepareTess());runs.push({phase:'tess-init',ms:initMs});
  for(const ref of references){const result=await page.evaluate(ref=>window.run({engine:'tess',...ref}),ref);runs.push({phase:'reused-crop',file:ref.file,name:ref.name,names:namesIn(result.words,ref.points),...result});console.log('reuse',ref.file,ref.name,Math.round(result.ms),runs.at(-1).names);await save();}
  for(const file of [...new Set(references.map(r=>r.file))]){const result=await page.evaluate(file=>window.probe('tess',file),file);runs.push({phase:'tess-full',file,...result});await save();}
  await page.evaluate(()=>window.dispose());
  }
  if(!extended&&!lifecycle&&!v6Variants&&!priority) for(const worker of [true,false]){
    const paddlePage=await pageFor();
    try{
      const start=Date.now(),init=await paddlePage.evaluate(worker=>window.preparePaddle(worker),worker);runs.push({phase:worker?'paddle-worker-init':'paddle-main-init',ms:init,wallMs:Date.now()-start});console.log('paddle-init',worker,init);await save();
      for(const file of [...new Set(references.map(r=>r.file))]){
        const result=await paddlePage.evaluate(file=>window.probe('paddle',file),file);
        const matches=references.filter(r=>r.file===file).map(ref=>({name:ref.name,names:namesIn(result.words,ref.points)}));
        runs.push({phase:worker?'paddle-worker-full':'paddle-main-full',file,matches,...result});console.log('paddle',worker,file,Math.round(result.ms),matches);await save();
      }
      if(worker){
        for(let repeat=0;repeat<3;repeat++){const result=await paddlePage.evaluate(()=>window.probe('paddle','colored.jpg'));runs.push({phase:'paddle-worker-repeat',repeat,...result});await save();}
        // OCR完了後の選択は、文字の位置と輪郭の照合のみ。
        const cache=await paddlePage.evaluate(points=>{const words=Array.from({length:100},(_,i)=>({center:[i/100,i/100],name:'部屋名'}));const start=performance.now();for(let i=0;i<1000;i++)words.filter(word=>points.reduce((a,p,j)=>{const q=points[(j+1)%points.length],[x,y]=word.center;return(p[1]>y)!==(q[1]>y)&&x<(q[0]-p[0])*(y-p[1])/(q[1]-p[1])+p[0]?!a:a;},false));return{iterations:1000,words:100,ms:performance.now()-start};},references[0].points);runs.push({phase:'cached-selection',...cache});await save();
      }
      await paddlePage.evaluate(()=>window.dispose());
    }catch(error){errors.push({worker,message:error.message});await save();console.log('paddle-error',worker,error.message);}
    finally{await paddlePage.close();}
  }
  if(extended){
    const probe=await pageFor();const init=await probe.evaluate(()=>window.preparePaddle(true));runs.push({phase:'paddle-extended-init',ms:init});
    for(const [magnification,quality]of [[1,'high'],[2,'low']])for(const file of [...new Set(references.map(r=>r.file))]){
      const result=await probe.evaluate(options=>window.run({engine:'paddle',...options}),{file,magnification,quality});
      const matches=references.filter(r=>r.file===file).map(ref=>({name:ref.name,names:namesIn(result.words,ref.points)}));
      runs.push({phase:'paddle-preprocessing',file,magnification,quality,matches,...result});console.log('variant',magnification,quality,file,Math.round(result.ms),matches);await save();
    }
    for(const ref of references){
      const full=runs.find(r=>r.phase==='paddle-worker-full'&&r.file===ref.file);
      if(full&&namesIn(full.words,ref.points).includes(ref.name))continue;
      for(const padding of [0,.1,.25]){
        const xs=ref.points.map(p=>p[0]),ys=ref.points.map(p=>p[1]),w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
        const l=Math.max(0,Math.min(...xs)-w*padding),r=Math.min(1,Math.max(...xs)+w*padding),t=Math.max(0,Math.min(...ys)-h*padding),b=Math.min(1,Math.max(...ys)+h*padding);
        const result=await probe.evaluate(options=>window.run({engine:'paddle',...options}),{file:ref.file,points:[[l,t],[r,t],[r,b],[l,b]]});
        runs.push({phase:'paddle-local-retry',file:ref.file,name:ref.name,padding,names:namesIn(result.words,ref.points),...result});console.log('padding',ref.file,ref.name,padding,Math.round(result.ms),runs.at(-1).names);await save();
      }
    }
    await probe.evaluate(()=>window.dispose());await probe.close();
    for(const kind of ['det','rec']){
      const path=join(directory,'models',`v6-${kind}.tar`);
      try{await readFile(path);}catch{const response=await fetch(`https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv6_small_${kind}_onnx_infer.tar`);if(!response.ok)throw Error('Model HTTP '+response.status);await writeFile(path,new Uint8Array(await response.arrayBuffer()));}
      sources.push({kind:'v6-'+kind,bytes:(await readFile(path)).length});
    }
    const v6=await pageFor();
    try{
      const init=await v6.evaluate(()=>window.preparePaddle(true,'v6'));runs.push({phase:'paddle-v6-init',ms:init});await save();
      for(const file of [...new Set(references.map(r=>r.file))]){
        const result=await v6.evaluate(file=>window.probe('paddle',file),file);const matches=references.filter(r=>r.file===file).map(ref=>({name:ref.name,names:namesIn(result.words,ref.points)}));
        runs.push({phase:'paddle-v6-full',file,matches,...result});console.log('v6',file,Math.round(result.ms),matches);await save();
      }
      await v6.evaluate(()=>window.dispose());
    }catch(error){errors.push({phase:'v6',message:error.message});await save();}finally{await v6.close();}
  }
  if(lifecycle){
    for(const strategy of ['serial','parallel']){
      const probe=await pageFor();const result=await probe.evaluate(strategy=>window.importTiming(strategy),strategy);runs.push({phase:'import-scheduling',...result});console.log('import',result);await save();await probe.evaluate(()=>window.dispose());await probe.close();
    }
    for(const kind of ['init','predict']){
      const probe=await pageFor();if(kind==='predict')await probe.evaluate(()=>window.preparePaddle(true));
      await probe.evaluate(kind=>window.startCancellable(kind),kind);await probe.waitForFunction(kind=>window.lastPaddleRequestType===kind,kind);
      const ms=await probe.evaluate(()=>window.cancelJob());await probe.waitForFunction(()=>window.cancelState.outer==='aborted');
      const state=await probe.evaluate(()=>window.cancelState);runs.push({phase:'cancellation',kind,ms,...state});console.log('cancel',kind,ms,state);await save();await probe.close();
    }
  }
  if(v6Variants){
    const probe=await pageFor();await probe.evaluate(()=>window.preparePaddle(true,'v6'));
    for(const [magnification,quality]of [[1,'high'],[2,'low']])for(const file of [...new Set(references.map(r=>r.file))]){
      const result=await probe.evaluate(options=>window.run({engine:'paddle',...options}),{file,magnification,quality});
      const matches=references.filter(r=>r.file===file).map(ref=>({name:ref.name,names:namesIn(result.words,ref.points)}));
      runs.push({phase:'paddle-v6-preprocessing',file,magnification,quality,matches,...result});console.log('v6-variant',magnification,quality,file,Math.round(result.ms),matches);await save();
    }
    await probe.evaluate(()=>window.dispose());await probe.close();
  }
  if(priority){
    for(const file of ['colored.jpg','monochrome.jpg'])for(const strategy of ['full-first','region-first']){
      const ref=references.find(r=>r.file===file&&['浴室','トイレ'].includes(r.name));
      const probe=await pageFor(),start=Date.now();const initMs=await probe.evaluate(()=>window.preparePaddle(true));
      let local,localAt;
      if(strategy==='region-first'){
        local=await probe.evaluate(options=>window.run({engine:'paddle',quality:'low',...options}),{file,points:ref.points});localAt=Date.now()-start;
      }
      const result=await probe.evaluate(file=>window.run({engine:'paddle',quality:'low',file}),file),fullAt=Date.now()-start;
      const localNames=local?namesIn(local.words,ref.points):[],fullNames=namesIn(result.words,ref.points);
      const candidateAt=localNames.includes(ref.name)?localAt:fullNames.includes(ref.name)?fullAt:null;
      runs.push({phase:'early-selection',file,name:ref.name,strategy,initMs,localAtMs:localAt,fullAtMs:fullAt,candidateAtMs:candidateAt,localNames,fullNames});console.log('early',runs.at(-1));await save();
      await probe.evaluate(()=>window.dispose());await probe.close();
    }
  }
  await page.close();await save();
}finally{try{await browser?.close();await server?.close();}finally{await unlink(lock);}}
