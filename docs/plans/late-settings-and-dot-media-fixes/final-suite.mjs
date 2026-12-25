import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const server=await createServer({envFile:false,cacheDir:process.env.T+'/suite-cache',server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
let failed=false;
try {for(const [file,env] of [['settings-response-races','SETTINGS_RACES_URL'],['settings-transfer','SETTINGS_TRANSFER_URL'],['personal-settings-pending','PERSONAL_SETTINGS_URL'],['linked-boundaries','LINKED_BOUNDARIES_URL'],['audio-audition','AUDIO_AUDITION_URL']]){
 const value=origin+(file==='linked-boundaries'?'/workspace/local':'');
 const child=spawn(process.execPath,['browser-tests/'+file+'.mjs'],{stdio:'inherit',env:{...process.env,[env]:value,BROWSER_TEST_CHANNEL:'bundled'}});
 const [code]=await once(child,'exit');console.log('SUITE',file,code);if(code)failed=true;
}}finally {await server.close();}process.exitCode=failed?1:0;
