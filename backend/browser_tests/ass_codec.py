"""Browser test bridge to the real pure codec. No Django, authentication or database."""
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from ass_format import (AssError, empty_document, parse_ass, serialize_ass, split_document,
                        apply_style_operation, import_style, style_usage, copy_lines, paste_lines, inspect_document, rejected_source_report)


def execute(action, data):
    if action == 'inspect':
        return {'issues': inspect_document(data['document'])}
    if action == 'clipboard':
        return {'text': copy_lines(**data)} if set(data) == {'document', 'ids'} else paste_lines(**data)
    if action == 'empty':
        return {'document': empty_document()}
    if action == 'parse':
        return {'document': parse_ass(data['source'])}
    if action == 'srt_export':
        from srt_format import serialize_srt
        return {'text': serialize_srt(data['document'])}
    if action == 'export':
        return {'text': serialize_ass(data['document'])}
    if action == 'split':
        return split_document(**data)
    if action == 'styles':
        document = data['document'] if data['operation'] == {'type': 'inspect'} else apply_style_operation(**data)
        return {'document': document, 'usage': style_usage(document)}
    if action == 'import':
        document = import_style(**data)
        return {'document': document, 'usage': style_usage(document)}
    if action == 'ui_fixture':
        document = empty_document()
        names = data.get('names', ['Default'])
        document = apply_style_operation(document, {'type': 'update', 'id': document['styles'][0]['id'], 'name': names[0], 'fields': {}})
        for name in names[1:]:
            document = apply_style_operation(document, {'type': 'copy', 'id': document['styles'][0]['id'], 'name': name, 'fields': {}})
        return {'document': document}
    raise ValueError('Unknown test action')


try:
    request = json.load(sys.stdin)
    print(json.dumps({'status': 200, 'body': execute(request['action'], request.get('data', {}))}))
except AssError as failure:
    if request['action'] == 'parse':
        report = rejected_source_report(request['data']['source'], failure)
        body = {'issues': report['issues'], 'report_truncated': report['truncated']}
    else:
        body = {'issues': [failure.issue]}
    print(json.dumps({'status': 422, 'body': body}))
