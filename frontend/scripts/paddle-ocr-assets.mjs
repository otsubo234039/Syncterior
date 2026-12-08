import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile,writeFile,mkdir,rename,unlink,readdir } from 'node:fs/promises';
import { dirname,join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 配布元と内容を固定し、実行時の外部CDNへのフォールバックを使わない。
export const roomNameModels=[
  {name:'det.tar',sha256:'781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30'},
  {name:'rec.tar',sha256:'f7e792bc836f36e7ef895ad47c426d75b0b75b1650caa6d63fe9418441ffba8c'},
].map(model=>({...model,url:`https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_${model.name.slice(0,3)}_onnx_infer.tar`}));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function paddleOcrAssets({cacheDirectory}={}){
  const require=createRequire(import.meta.url),id='\0room-name-ocr-assets';
  const sdk=dirname(fileURLToPath(import.meta.resolve('@paddleocr/paddleocr-js')));
  const ort=join(dirname(fileURLToPath(import.meta.resolve('onnxruntime-web'))),'..');
  const cache=cacheDirectory??join(dirname(require.resolve('vite/package.json')),'../.cache/syncterior-ocr');
  let filesPromise,command,base;
  async function files(){
    return filesPromise??=(async()=>{
      await mkdir(cache,{recursive:true});const result={};
      for(const model of roomNameModels){
        const path=join(cache,model.sha256+'.tar');let bytes;
        try{bytes=await readFile(path);if(digest(bytes)!==model.sha256)bytes=null;}catch{}
        if(!bytes){
          const response=await fetch(model.url,{signal:AbortSignal.timeout(120_000)});
          if(!response.ok)throw Error(`室名OCRモデルの取得に失敗しました: HTTP ${response.status}`);
          bytes=Buffer.from(await response.arrayBuffer());
          if(digest(bytes)!==model.sha256)throw Error('室名OCRモデルのチェックサムが一致しません。');
          const temporary=path+'.'+process.pid+'.tmp';
          try{await writeFile(temporary,bytes);await rename(temporary,path);}finally{await unlink(temporary).catch(()=>{});}
        }
        result[model.name]=bytes;
      }
      const worker=(await readdir(join(sdk,'assets'))).filter(name=>/^worker-entry-.*\.js$/.test(name));
      if(worker.length!==1)throw Error('PaddleOCR Workerの固定版アセットを確認してください。');
      result['room-name-worker.js']=await readFile(join(sdk,'assets',worker[0]));
      for(const name of ['ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'])result[name]=await readFile(join(ort,'dist',name));
      return result;
    })().catch(error=>{filesPromise=null;throw error;});
  }
  const names=['room-name-worker.js','det.tar','rec.tar','ort-wasm-simd-threaded.jsep.mjs'];
  return{name:'room-name-ocr-assets',configResolved(config){command=config.command;base=config.base;},
    resolveId(source){if(source==='virtual:room-name-ocr-assets')return id;},
    async load(source){
      if(source!==id)return;
      const assets=await files();
      if(command==='serve')return `export const urls=${JSON.stringify(Object.fromEntries(names.map(name=>[name,base+'__room-ocr/'+name])))};`;
      // ORTのモジュールがWASMを相対参照するので、同じ固定ディレクトリへ配置する。
      const folder='assets/room-ocr-'+digest(Buffer.concat(Object.values(assets))).slice(0,12);
      const refs=Object.fromEntries(Object.entries(assets).map(([name,bytes])=>[name,this.emitFile({type:'asset',fileName:`${folder}/${name}`,source:bytes})]));
      return `export const urls={${names.map(name=>`${JSON.stringify(name)}:import.meta.ROLLUP_FILE_URL_${refs[name]}`).join(',')}};`;
    },
    configureServer(server){server.middlewares.use(async(req,res,next)=>{
      const path=new URL(req.url,'http://localhost').pathname,prefix=base+'__room-ocr/';
      if(!path.startsWith(prefix))return next();
      try{const assets=await files(),name=path.slice(prefix.length);if(!Object.hasOwn(assets,name)){res.statusCode=404;res.end();return;}
        res.setHeader('Content-Type',name.endsWith('.js')||name.endsWith('.mjs')?'text/javascript':name.endsWith('.wasm')?'application/wasm':'application/octet-stream');res.end(assets[name]);
      }catch(error){res.statusCode=500;res.end(error.message);}
    });},
  };
}
