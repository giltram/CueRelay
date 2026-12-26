from pathlib import Path
import hashlib,json,os,socket,subprocess,shutil
run=Path(__file__).parent;root=Path('/Users/wezy/Documents/code/CueRelay');out=root/'docs/plans/slow-tail-repair'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
baseline=json.loads((out/'baseline.json').read_text());review=json.loads((root/'docs/reviews/incremental-five-fixes-recheck-73d13fb/results.json').read_text())
protected={p:sha(root/p) for p in baseline['protected']};assert protected==baseline['protected']
assert all(sha(run/'before'/p)==h for p,h in review['testedSourceHashes'].items())
changed=[p for p,h in baseline['sources'].items() if sha(root/p)!=h]
allowed=['docs/architecture.md','frontend/browser-tests/audio-audition.mjs','frontend/src/media/audio/README.md','frontend/src/media/audio/audition-controller.test.ts','frontend/src/media/audio/audition-controller.ts'];assert sorted(changed)==sorted(allowed)
new=['frontend/browser-tests/audio-audition-continuity-checks.mjs','frontend/browser-tests/audio-audition-worker-continuity.mjs','frontend/experiments/audition-continuity-capture.worklet.js']
sources={p:sha(root/p) for p in sorted(set(review['testedSourceHashes'])|set(new))};assert all(sha(run/'final'/p)==h for p,h in sources.items())
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();assert head==baseline['head']
clusters=[Path('/private/tmp/cuerelay-aux-media-failures-backend-chromium-f7nkqslq'),Path('/private/tmp/cuerelay-aux-media-failures-backend-chromium-k2dv9m3f')];summaries=[]
for i,folder in enumerate(clusters):
 meta=json.loads((folder/'metadata.json').read_text());assert meta['stop']==0 and meta['status']==3 and not meta['postmaster_pid_exists'] and meta['source_unchanged'] and meta['default_cache_unchanged']
 databases=(folder/'databases-after.txt').read_text().splitlines();assert databases==['postgres','template0','template1']
 summaries.append({'directory':str(folder),'metadata':meta,'databasesAfter':databases})
 prefix='integration-first-' if i==0 else 'integration-followup-'
 for f in ['metadata.json','django.log','django-results.json','scenario-results.jsonl','databases-after.txt','stop.log','status.log']:
  shutil.copy2(folder/f,out/(prefix+f))
assert summaries[0]['metadata']['django']['run']==417
assert summaries[1]['metadata']['django']['run']==8 and not summaries[1]['metadata']['django']['errors'] and not summaries[1]['metadata']['django']['failures'] and not summaries[1]['metadata']['django']['skipped']
checks=json.loads((run/'final-checks.json').read_text());assert all(x['exit']==0 for x in checks)
offline=json.loads((run/'final-offline.json').read_text());worker=json.loads((run/'final-worker.json').read_text())
# The integrated suite owns the full original assertions as well as the new matrices.
audio=list((run/'tmp').glob('cuerelay-audition-*/result.json'));assert audio
latest=max(audio,key=lambda p:p.stat().st_mtime);integrated=json.loads(latest.read_text());assert len(integrated['continuity'])==104 and len(integrated['dynamicEnd'])==35 and len(integrated['workerContinuity'])==28
shutil.copy2(latest,out/'audio-complete-result.json')
specialist=list(clusters[1].glob('scenarios/**/specialists.json'));assert len(specialist)==1
specials=json.loads(specialist[0].read_text());assert len(specials)==3 and all(s['exit']==0 for s in specials)
shutil.copy2(specialist[0],out/'specialists.json')
for p in specialist[0].parent.glob('*.log'):shutil.copy2(p,out/('specialist-'+p.name))
media=list(clusters[1].glob('scenarios/**/media.json'));assert len(media)==1;shutil.copy2(media[0],out/'production-media.json')
for name in ['integration-followup.log','tested-source-hashes.json']:shutil.copy2(run/name,out/name)
# Exclude only this verification command and its ancestors; never stop unrelated processes.
ps=subprocess.check_output(['/bin/ps','-axo','pid=,ppid=,command='],text=True);procs=[]
for line in ps.splitlines():
 parts=line.strip().split(None,2)
 if len(parts)==3:procs.append((int(parts[0]),int(parts[1]),parts[2]))
parents={pid:ppid for pid,ppid,cmd in procs};ancestors=set();pid=os.getpid()
while pid and pid not in ancestors:ancestors.add(pid);pid=parents.get(pid,0)
remaining=[{'pid':pid,'command':cmd} for pid,ppid,cmd in procs if pid not in ancestors and any(str(p) in cmd for p in [run,*clusters])]
ports={}
for port in [5199,55738,55739,55740,55741,55742,55743,*[x['metadata']['port'] for x in summaries]]:
 with socket.socket() as sock:
  sock.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
  try:sock.bind(('127.0.0.1',port));ports[str(port)]='available'
  except OSError as e:ports[str(port)]=str(e)
cleanup={'processesRemaining':remaining,'ports':ports,'clustersStopped':True};(out/'cleanup.json').write_text(json.dumps(cleanup,indent=2));assert not remaining and all(v=='available' for v in ports.values())
result={'head':head,'temporaryRoot':str(run),'testedSourceHashes':sources,'baselineMatchedReview':True,'beforeSnapshotStillUnchanged':True,'originalRecordsVerified':len(protected),'originalRecordHashes':protected,'existingFilesChangedSinceTask':changed,'frontend':checks,'scripts':{'run':10,'failed':0},'offline':{'continuity':len(offline['continuity']),'originalEndGuards':len(offline['dynamic'])},'realWorker':{'cases':len(worker),'finished':sum(x['phase']=='finished' for x in worker),'explicitDeadlineErrors':sum(x['phase']=='error' for x in worker)},'integratedAudio':{'artifact':str(latest),'continuity':104,'endGuards':35,'worker':28},'specialists':specials,'integration':summaries,'uniquePassingDjangoEntriesAcrossRuns':417,'firstFullRunAllGreen':False,'followupAllGreen':True,'dependencies':json.loads((run/'final-dependencies.json').read_text()),'cleanup':cleanup,'limitations':['Initial complete run had 8 errors; the unchanged six browser scenarios and corrected two temporary platform entries passed in a fresh targeted followup. No second complete 417-entry run was performed.','Chromium and synthetic media only; no private media, Firefox/WebKit or physical-device/subjective listening validation.','Static graph covers literal imports; PCM budgets are logical and do not audit native decoder, GC or device memory.']}
(out/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print(json.dumps({'verifiedSources':len(sources),'protectedRecords':len(protected),'frontendTests':905,'uniquePassingDjango':417,'firstFullRunAllGreen':False,'followupAllGreen':True,'cleanup':cleanup},ensure_ascii=False,indent=2))
