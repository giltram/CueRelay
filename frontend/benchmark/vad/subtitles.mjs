const time=s=>{
  const m=s.trim().match(/^(\d+):(\d{2}):(\d{2})[.,](\d{1,3})$/);
  if(!m || +m[2]>59 || +m[3]>59)throw Error('无效字幕时间码: '+s);
  return ((+m[1]*60 + +m[2])*60 + +m[3])*1000 + +(m[4].padEnd(3,'0'));
};
export function parseSubtitles(text,extension,styles) {
  const rows=[],excluded=[],warnings=[],styleCounts={};
  text=text.replace(/^\uFEFF/,'');
  if(extension.toLowerCase()==='.srt') {
    for(const [i,block] of text.trim().split(/\r?\n\s*\r?\n/).entries()) {
      const lines=block.split(/\r?\n/), index=lines.findIndex(l=>l.includes('-->'));
      if(index<0){if(block.trim())warnings.push('SRT 块无时间码 '+(i+1));continue;}
      const parts=lines[index].split('-->');
      const row={id:i+1,start:time(parts[0]),end:time(parts[1].trim().split(/\s/)[0]),style:'SRT'};
      styleCounts.SRT=(styleCounts.SRT||0)+1;
      if(!lines.slice(index+1).join('').replace(/<[^>]*>/g,'').trim()||row.end<=row.start) excluded.push({id:row.id,reason:'空行或无效区间'});
      else rows.push(row);
    }
  } else {
    let section='',format=[];
    for(const [i,line] of text.split(/\r?\n/).entries()) {
      if(/^\[.*\]$/.test(line.trim())){section=line.trim().toLowerCase();continue;}
      if(section!=='[events]'||!line.trim())continue;
      if(/^Format:/i.test(line)){format=line.slice(line.indexOf(':')+1).split(',').map(x=>x.trim().toLowerCase());continue;}
      if(!/^(Dialogue|Comment):/i.test(line))continue;
      if(!format.length||format.at(-1)!=='text')throw Error('ASS Events Format 缺失或 Text 不在末列，拒绝猜测');
      const kind=line.slice(0,line.indexOf(':')).toLowerCase();
      const fields=line.slice(line.indexOf(':')+1).trimStart().split(',');
      if(fields.length<format.length)throw Error('ASS 字段不足，源行 '+(i+1));
      const get=k=>fields[format.indexOf(k)]?.trim();
      if(!get('start')||!get('end')||!get('style'))throw Error('ASS 必要字段缺失，源行 '+(i+1));
      const style=get('style'),body=fields.slice(format.length-1).join(',').replace(/\{[^}]*\}/g,'').replace(/\\[Nnh]/g,' ').trim();
      if(kind==='dialogue')styleCounts[style]=(styleCounts[style]||0)+1;
      const row={id:i+1,start:time(get('start')),end:time(get('end')),style};
      const reason=kind==='comment'?'Comment':!body?'空行/标签':row.end<=row.start?'无效区间':!styles.includes(style)?'未选择样式':null;
      if(reason)excluded.push({id:row.id,style,reason});else rows.push(row);
    }
  }
  return {rows,excluded,warnings,styleCounts};
}
