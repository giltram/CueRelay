import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from './repo/frontend/node_modules/playwright/index.mjs';
const t='/private/tmp/cuerelay-final-fixes-j2dv_ths';
const report=JSON.parse(await readFile(t+'/repo/.local-vad-benchmark/results.json','utf8'));
assert.equal(report.search.tuningId,'inside');assert.equal(report.ranking.length,41);
assert.equal(report.samples.at(-1).baseline.scored,false);assert.equal(report.samples.at(-1).baseline.reference.length,1);
assert.equal(report.aggregate.baseline.referenceCount,4);assert.equal(report.aggregate.selected.precision,0);
const browser=await chromium.launch({headless:true});
try{const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));
await page.goto('file://'+t+'/repo/.local-vad-benchmark/report.html');
assert.deepEqual(await page.locator('#data').evaluate(e=>JSON.parse(e.textContent)),report);
const findings=await page.locator('#findings').innerText();assert(findings.includes('unrated：清单指定不评分'));assert.equal(findings.split('此片参与调参').length-1,1);
for(const s of report.samples){await page.selectOption('#sample',s.id);for(const mode of ['baseline','selected']){await page.selectOption('#mode',mode);const scope=await page.locator('#scope').innerText();if(s.id==='unrated')assert(scope.includes('清单指定不评分'));}}
assert.deepEqual(errors,[]);console.log(JSON.stringify({browser:browser.version(),tuningId:report.search.tuningId,ranking:report.ranking.length,aggregate:report.aggregate,findings,errors}));
}finally{await browser.close()}
