// One-off evidence: copy to ISOLATION_ROOT/performance/comparison.test.ts; sibling base/repo are the two snapshots.
import {it,expect} from 'vitest';
import {writeFileSync} from 'node:fs';
import {qcFixCatalog as beforeCatalog,planQcFixes as beforePlan} from '../base/frontend/src/subtitle-qc/plan-fixes';
import {qcFixCatalog as afterCatalog,planQcFixes as afterPlan} from '../repo/frontend/src/subtitle-qc/plan-fixes';
import {checkSubtitles} from '../repo/frontend/src/subtitle-qc/check-subtitles';
import {defaultQcRules} from '../repo/frontend/src/contracts/qc-rules';
import {testStyle,testScript} from '../repo/frontend/src/contracts/subtitles.test-fixtures';
it('compares paired dense catalog sizes and exact plans',()=>{
 const rules=structuredClone(defaultQcRules);rules.enabled['invisible-character']=true;
 const results=[];
 for (const hits of [1024,2048,4096,8192]) {
  const document={schema_version:2 as const,source:'',script:testScript,styles:[testStyle('Dialogue')],cues:[{id:'new-1',style_id:'Dialogue',text:'甲\u200b'.repeat(hits),start_ms:0,end_ms:3000}]};
  const issues=checkSubtitles(document,{rules});
  const row={hits,before:[],after:[]};
  for(let repeat=0;repeat<3;repeat++) {
   const start=performance.now(),before=beforeCatalog(document,issues,rules),middle=performance.now(),after=afterCatalog(document,issues,rules),end=performance.now();
   row.before.push(middle-start);row.after.push(end-middle);
   expect(after).toEqual(before);
   expect(afterPlan(document,after,{kinds:['invisible-character']},rules)).toEqual(beforePlan(document,before,{kinds:['invisible-character']},rules));
  }
  results.push({...row,beforeMedian:[...row.before].sort((a,b)=>a-b)[1],afterMedian:[...row.after].sort((a,b)=>a-b)[1]});
 }
 writeFileSync('../performance.json',JSON.stringify(results,null,2));
 console.log(JSON.stringify(results));
},30000);
