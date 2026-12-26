import {createServer} from './final/frontend/node_modules/vite/dist/node/index.js';
import {chromium} from './final/frontend/node_modules/playwright/index.mjs';
import {checkAuditionContinuity} from './final/frontend/browser-tests/audio-audition-continuity-checks.mjs';
import {checkDynamicAuditionEnd} from './final/frontend/browser-tests/audio-audition-end-checks.mjs';
import {writeFileSync} from 'node:fs';
const r=import.meta.dirname,s=await createServer({envFile:false,cacheDir:r+'/cache/offline-final',server:{host:'127.0.0.1',port:55741,strictPort:true,proxy:{'/api':'http://127.0.0.1:1'}}});
let b;try{await s.listen();b=await chromium.launch();const p=await b.newPage();await p.goto('http://127.0.0.1:55741/experiments/audio-audition.html');const continuity=await checkAuditionContinuity(p),dynamic=await checkDynamicAuditionEnd(p);writeFileSync(r+'/final-offline.json',JSON.stringify({continuity,dynamic},null,2));console.log('passed',continuity.length,'continuity +',dynamic.length,'end protection')}finally{await b?.close();await s.close()}
