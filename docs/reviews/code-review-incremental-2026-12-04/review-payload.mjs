import {chromium} from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{const page=await browser.newPage();await page.route('**/api/**',route=>route.fulfill({status:401,json:{error:{code:'authentication_required',message:'fixture'}}}));
await page.goto('http://127.0.0.1:5298');await page.evaluate(()=>{document.body.innerHTML='<input type="file" id="fixture"><video muted></video>';});
await page.locator('#fixture').setInputFiles(process.env.REVIEW_DIR+'/single-cluster.webm');
const result=await page.evaluate(async()=>{const file=document.querySelector('input').files[0];const video=document.querySelector('video');video.src=URL.createObjectURL(file);await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;});const {measure}=await import('/browser-tests/review-payload-fixture.ts');const measured=await measure(file);return {...measured,videoDuration:video.duration,videoWidth:video.videoWidth,videoHeight:video.videoHeight};});
console.log(JSON.stringify(result));writeFileSync(process.env.REVIEW_DIR+'/media-payload-browser.json',JSON.stringify(result,null,2));
}finally{await browser.close();}
