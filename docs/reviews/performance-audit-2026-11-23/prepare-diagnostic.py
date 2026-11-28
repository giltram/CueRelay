from pathlib import Path
import shutil
p=Path('/private/tmp/cuerelay-perf-audit-stmtom0i');src=p/'workspace';dst=p/'diagnostic-workspace'
shutil.copytree(src,dst,symlinks=True,ignore=shutil.ignore_patterns('dist','.open-source-cache','__pycache__'))
(dst/'.open-source-cache').symlink_to(src/'.open-source-cache',target_is_directory=True)
f=dst/'frontend/src/diagnostics/recorder.ts';s=f.read_text();s=s.replace('    try {\n      if (scope !== this.version', '    const auditStarted = performance.now();\n    try {\n      if (scope !== this.version',1)
s=s.replace('    } catch { this.storageFailed = true; }','    } catch { this.storageFailed = true; } finally {\n      const audit = (globalThis as any).__auditRecord ??= { calls: 0, ms: 0 };\n      audit.calls++; audit.ms += performance.now() - auditStarted;\n    }',1);f.write_text(s)
f=dst/'frontend/browser-tests/audit-combined.mjs';s=f.read_text().replace('mainCounts:[2000,5000],rates:[1,4]','mainCounts:[5000],rates:[4]')
s=s.replace('posts:d.workerPosts}});','posts:d.workerPosts,record:{...(window.__auditRecord??{calls:0,ms:0})}}});')
s=s.replace('return {elapsedMs:performance.now()-s.at,','return {diagnosticCalls:(window.__auditRecord?.calls??0)-s.record.calls,diagnosticMs:(window.__auditRecord?.ms??0)-s.record.ms,elapsedMs:performance.now()-s.at,')
s=s.replace(' const {context,page,cdp,network}=await setup(5000,1);',' if(process.env.AUDIT_DIAGNOSTIC) { assert.deepEqual(report.errors,[]); save(); await browser.close(); process.exit(0); }\n const {context,page,cdp,network}=await setup(5000,1);')
f.write_text(s)
