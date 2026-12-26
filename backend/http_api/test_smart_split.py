from copy import deepcopy
from django.test import Client, SimpleTestCase
from ass_format import empty_document


class SmartSplitContractTests(SimpleTestCase):
    # SimpleTestCase forbids any database use, including session/project reads.
    def test_pure_endpoint_requires_explicit_time_and_no_project_identity(self):
        client = Client(enforce_csrf_checks=True)
        doc = empty_document()
        doc['cues'] = [{'id': 'new-row', 'start_ms': 10000, 'end_ms': 15000,
                        'text': r'甲\N乙', 'style_id': doc['styles'][0]['id']}]
        payload = dict(document=doc, cue_id='new-row', mode='smart', position=3, split_at=11200)
        before = deepcopy(payload)
        response = client.post('/api/ass/split', payload, content_type='application/json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([c['text'] for c in response.json()['document']['cues']], ['甲', '乙'])
        self.assertEqual(payload, before)
        for invalid in [{k: v for k, v in payload.items() if k != 'split_at'},
                        {**payload, 'revision': 1}, {**payload, 'project_id': 1},
                        {**payload, 'mode': 'text'}]:
            self.assertEqual(client.post('/api/ass/split', invalid, content_type='application/json').status_code, 400)
        self.assertEqual(client.post('/api/ass/split', {**payload, 'split_at': 10000}, content_type='application/json').status_code, 422)
