import {createServer} from '/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/baseline/frontend/node_modules/vite/dist/node/index.js';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {writeFile} from 'node:fs/promises';
const execute=promisify(execFile), root="/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9/baseline", output="/var/folders/cb/g5d9zp7j4hscwq5bclqwmj7w0000gn/T/cuerelay-review-20261206-7p02ix_9";
const server=await createServer({root:root+'/frontend',configFile:root+'/frontend/vite.config.ts',envFile:false,cacheDir:output+'/baseline-cache',server:{host:'127.0.0.1',port:53873,strictPort:true}});
await server.listen(); const results=[];
try {
 for (const [script,variable,suffix] of [['project-settings','PROJECT_SETTINGS_URL','']]) {
  const started=Date.now(); let result;
  try { result=await execute('node',['browser-tests/'+script+'.mjs'],{cwd:root+'/frontend',env:{...process.env,BROWSER_TEST_CHANNEL:'bundled',[variable]:'http://127.0.0.1:53873'+suffix},timeout:270000,maxBuffer:8000000}); result.code=0; } catch(e){ result=e; }
  await writeFile(output+'/baseline-'+script+'.log',(result.stdout||'')+'\n'+(result.stderr||''));
  results.push({script,exit:result.code??1,seconds:(Date.now()-started)/1000}); console.log(JSON.stringify(results.at(-1)));
  await writeFile(output+'/baseline-results.json',JSON.stringify(results,null,2));
 }
} finally {await server.close();}
process.exitCode=results.some(x=>x.exit!==0)?1:0;
