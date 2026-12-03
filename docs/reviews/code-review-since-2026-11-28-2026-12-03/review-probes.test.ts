import { it, expect } from 'vitest';
import { createTxtFilling, prepareTxtFill, retargetTxtFilling, txtTargetDecision } from './txt-filling';
import { isTxtFillingDraft } from '../workspace-drafts/txt-filling-validation';
import { createHistory } from '../workspace-ui/edit-history';
import { sameSnapshotValue } from './snapshot-equality';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import type { AssDocument } from '../contracts/subtitles';
let serial=0; const id=()=>`review-${++serial}`;
const doc=():AssDocument=>({schema_version:2,source:'',script:testScript,styles:[testStyle('Default')],cues:[{id:'one',start_ms:0,end_ms:1000,text:'',style_id:testStyle('Default').id}]});
it('recovery loses a valid assignment solely through JSON object key order',()=>{
 const before=doc(), draft=createTxtFilling(before,'one','review body',id);
 const filled=prepareTxtFill(before,draft,0,11,id);
 const reordered=JSON.parse(JSON.stringify(filled.document,(_key,value)=>value && typeof value==='object' && !Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value));
 expect(sameSnapshotValue(filled.document,reordered)).toBe(true);
 expect(isTxtFillingDraft(filled.draft)).toBe(true);
 expect(txtTargetDecision(retargetTxtFilling(filled.document,filled.draft,'one'),filled.document).kind).toBe('replace');
 const recovered=createHistory({document:reordered,txtFilling:filled.draft,selectedId:'one',startText:'0',endText:'1'}).present;
 const decision=txtTargetDecision(retargetTxtFilling(reordered,recovered.txtFilling!,'one'),reordered);
 console.log('equal documents:',sameSnapshotValue(filled.document,reordered),'recovered decision:',decision);
 expect(decision).toEqual({kind:'blocked',reason:'modified'});
});
it('every accepted speaker selection should be a recoverable draft',()=>{
 const failures=[];
 for (const source of ['b: abc','  b: abc','b: abc\r\nb: def','b: abc\n\n b: def','\r\nb: abc','b: a\r\nb: b','b: a   \n b: b']) {
  for(let a=0;a<source.length;a++) for(let b=a+1;b<=source.length;b++) {
   const d=doc(); let filled;
   try {filled=prepareTxtFill(d,createTxtFilling(d,'one',source,id),a,b,id,[{aliases:['b'],style_name:'Default'}]);} catch {continue;}
   if(!isTxtFillingDraft(filled.draft)) failures.push({source,a,b,filled});
  }
 }
 console.log('invalid accepted drafts',JSON.stringify(failures)); expect(failures).toEqual([]);
});
