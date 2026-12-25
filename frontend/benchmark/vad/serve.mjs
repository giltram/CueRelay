import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const out=resolve(dirname(fileURLToPath(import.meta.url)),'../../../.local-vad-benchmark');
const map=JSON.parse(await readFile(resolve(out,'media-map.json'),'utf8'));
const port=Number(process.env.VAD_REPORT_PORT||5199);
const server=createServer(async(req,res)=>{
  try {
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
    if(req.headers.host!==`127.0.0.1:${port}`&&req.headers.host!==`localhost:${port}`){res.writeHead(403).end();return;}
    const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;
    let file,type;
    if(path==='/'||path==='/report.html'){file=resolve(out,'report.html');type='text/html; charset=utf-8';}
    else if(path==='/results.json'){file=resolve(out,'results.json');type='application/json';}
    else if(path==='/media'||path.startsWith('/media/')){
      // Query IDs survive URL dot-segment normalization; retain older report URLs.
      const id=path==='/media'?url.searchParams.get('id'):decodeURIComponent(path.slice(7));
      if(id!==null&&Object.hasOwn(map,id))file=map[id];
      type='video/mp4';
    }
    if(!file){res.writeHead(404).end();return;}
    const {size}=await stat(file);let start=0,end=size-1,status=200;
    if(req.headers.range){const m=req.headers.range.match(/^bytes=(\d+)-(\d*)$/);if(!m){res.writeHead(416).end();return;}start=+m[1];end=m[2]?Math.min(+m[2],end):end;status=206;if(start>end){res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();return;}}
    const headers={'Content-Type':type,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src 'self' blob:; connect-src 'none'; img-src 'none'; base-uri 'none'; frame-ancestors 'none'"};
    if(status===206)headers['Content-Range']=`bytes ${start}-${end}/${size}`;
    res.writeHead(status,headers);if(req.method==='HEAD')res.end();else createReadStream(file,{start,end}).pipe(res);
  }catch{res.writeHead(500).end('本地读取失败');}
});
server.listen(port,'127.0.0.1',()=>console.log(`离线报告：http://127.0.0.1:${port}/ （Ctrl+C 停止）`));
