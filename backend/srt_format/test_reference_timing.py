import json
from pathlib import Path
from django.test import SimpleTestCase
from srt_format import parse_reference_srt, parse_srt, reference_timing


class ReferenceTimingTests(SimpleTestCase):
    def test_shared_browser_examples_and_no_mutation(self):
        sample = json.loads((Path(__file__).parent / 'fixtures/reference-timing.json').read_text())
        original = json.dumps(sample['references'])
        self.assertEqual(reference_timing(sample['references']), sample['ranges'])
        self.assertEqual(json.dumps(sample['references']), original)
        self.assertEqual(len(sample['references']) - len(sample['ranges']), sample['invalid'])

    def test_formal_srt_quantization_is_reused_without_dropping_empty_bodies(self):
        source = '1\n00:00:01,234 --> 00:00:01,235\n\n2\n00:00:02,001 --> 00:00:02,004\n'
        reference = parse_reference_srt(source)
        self.assertEqual(reference_timing(reference), [{'start_ms': 1230, 'end_ms': 1240}])
        self.assertEqual(reference[0], {'start_ms': 1234, 'end_ms': 1235, 'text': ''})
        self.assertEqual(parse_srt(source)['cues'][0]['start_ms'], 1230)
        self.assertEqual(parse_srt(source)['cues'][0]['end_ms'], 1240)
