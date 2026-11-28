"""Summarize saved production/probe JSON; never read subtitle text or media."""
import argparse
import json
import statistics
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('production', type=Path)
parser.add_argument('--probe', type=Path)
parser.add_argument('--server-log', type=Path)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
server = {}
if args.server_log:
    for line in args.server_log.read_text().splitlines():
        if not line.startswith('{'):
            continue
        item = json.loads(line)
        if item.get('event') == 'http_result':
            server[item['request_id']] = item['duration_ms']

def metric(values):
    return {'n': len(values), 'median': round(statistics.median(values), 3), 'min': round(min(values), 3), 'max': round(max(values), 3)} if values else None

def summarize(path):
    report = json.loads(path.read_text())
    output = {'browser': report['browser'], 'failure': report.get('failure'), 'errors': report['errors'], 'configurations': []}
    for count in report['mainCounts']:
        for variant in [v['name'] for v in report['variants']]:
            samples = [sample for run in report['runs'] if run['count'] == count and run['variant'] == variant for sample in run['samples']]
            stages = {}
            for name in ['replace', 'undoReplace', 'shift', 'undoShift']:
                data = [sample[name] for sample in samples]
                http = [request for stage in data for request in stage['network'] if request['path'] == '/api/ass/export']
                stage = {'feedbackMs': metric([d['actionResult'] for d in data if isinstance(d.get('actionResult'), (int, float))]),
                    'scriptMs': metric([d['scriptMs'] for d in data]),
                    'longTasks': {'totalCount': sum(d['tasks']['n'] for d in data), 'maxMs': max((d['tasks']['max'] for d in data), default=0)},
                    'httpRequestMs': metric([r['durationMs'] for r in http if 'durationMs' in r]),
                    'serverRequestMs': metric([server[r['requestId']] for r in http if r.get('requestId') in server])}
                if data and 'record' in data[0]:
                    stage['record'] = {key: metric([d['record'][key] for d in data]) for key in ['calls', 'editorCalls', 'batchCalls', 'ms', 'maxMs']}
                    stage['observeMs'] = metric([d['edit']['ms'] for d in data if d.get('edit')])
                    stage['observeMaxMs'] = metric([d['edit']['maxMs'] for d in data if d.get('edit')])
                    stage['sampleMs'] = metric([d['sample']['ms'] for d in data if d.get('sample')])
                    stage['prepareMs'] = metric([d['prepare']['ms'] for d in data if d.get('prepare')])
                    stage['previewReadyMs'] = metric([d['previewReadyMs'] for d in data])
                stages[name] = stage
            output['configurations'].append({'count': count, 'variant': variant, 'rounds': len(samples), 'finalPreviewPhases': sorted({s['previewAtEnd'] for s in samples}), 'stages': stages})
    return output

result = {'production': summarize(args.production)}
if args.probe:
    result['probe'] = summarize(args.probe)
args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
