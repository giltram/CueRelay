import {createServer} from './final/frontend/node_modules/vite/dist/node/index.js';
import {uiDocument,codec} from './final/frontend/browser-tests/ass-codec.mjs';
import {writeFileSync} from 'node:fs';
const r=import.meta.dirname,doc=uiDocument(),base='http://127.0.0.1:55742',results=[];
const server=await createServer({envFile:false,cacheDir:r+'/cache/aux-extraction',server:{host:'127.0.0.1',port:55742,strictPort:true,proxy:{}},plugins:[{name:'isolated-aux-api',configureServer(s){s.middlewares.use(async(req,res,next)=>{
 const path=req.url?.split('?')[0];if(!path?.startsWith('/api/'))return next();let result;
 const fixtures={'/api/auth/session':{user:{id:1,username:'synthetic-audio',is_dev:false}},'/api/me/settings':{audio_display_mode:'spectrum',shortcut_overrides:{},handbook_seen:true},'/api/organizations':{organizations:[]},'/api/ass/empty':{document:doc}};
 if(fixtures[path])result={status:200,body:fixtures[path]};
 else if(path==='/api/ass/export'||path==='/api/ass/import'){const blocks=[];for await(const b of req)blocks.push(b);result=codec(path.endsWith('import')?'parse':'export',JSON.parse(Buffer.concat(blocks).toString()))}
 else result={status:404,body:{error:{code:'not_found',message:'synthetic fixture only'}}};
 res.writeHead(result.status,{'Content-Type':'application/json'});res.end(JSON.stringify(result.body));
})}}]});
try{await server.listen();Object.assign(process.env,{AUDIO_PROBE_URL:base+'/experiments/audio-probe.html',AUDIO_TIMELINE_URL:base,AUDIO_REUSE_URL:base,BROWSER_TEST_CHANNEL:'bundled'});
for(const script of ['local-audio']){const start=performance.now();try{await import('./final/frontend/browser-tests/'+script+'.mjs');results.push({script,exit:0,seconds:(performance.now()-start)/1000})}catch(e){console.error(script,e);results.push({script,exit:1,error:String(e),seconds:(performance.now()-start)/1000})}}
}finally{await server.close();writeFileSync(r+'/aux-extraction.json',JSON.stringify(results,null,2));console.log(results)}
if(results.some(x=>x.exit))process.exitCode=1;
