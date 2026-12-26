from copy import deepcopy
from pathlib import Path
from unittest import TestCase
from uuid import UUID
from ass_format import AssError, empty_document, parse_ass, serialize_ass, split_document


def document_with(text='', start=10000, end=16000):
    doc = empty_document()
    doc['cues'] = [{'id': 'new-original', 'start_ms': start, 'end_ms': end, 'text': text, 'style_id': doc['styles'][0]['id']}]
    return doc


class SplitTests(TestCase):
    def test_smart_uses_both_explicit_positions_and_never_text_proportion(self):
        doc = document_with('你知道吗，我昨天在学校碰到了一个老朋友', 10000, 15000)
        before = deepcopy(doc)
        result = split_document(doc, 'new-original', 'smart', 5, 11200)
        self.assertEqual([(c['start_ms'], c['end_ms'], c['text']) for c in result['document']['cues']], [
            (10000, 11200, '你知道吗，'), (11200, 15000, '我昨天在学校碰到了一个老朋友')])
        self.assertEqual(doc, before)
        # Shorter than QC's threshold is valid and receives no automatic extension.
        result = split_document(doc, 'new-original', 'smart', 5, 10010)
        self.assertEqual(result['document']['cues'][0]['end_ms'], 10010)
        empty = split_document(document_with(), 'new-original', 'smart', None, 13000)
        self.assertEqual([c['text'] for c in empty['document']['cues']], ['', ''])

    def test_smart_line_breaks_remove_only_one_adjacent_separator(self):
        for text, position, expected in [
            (r'甲\N乙', 1, ['甲', '乙']), (r'甲\N乙', 3, ['甲', '乙']),
            (r'甲\n乙', 3, ['甲', '乙']), (r'甲\N\n乙', 3, ['甲', r'\n乙']),
            (r' 甲，\N乙 丙！ ', 6, [r' 甲，\N乙', ' 丙！ ']),
            (r'甲\N乙\N丙', 4, [r'甲\N乙', '丙']),
        ]:
            with self.subTest(text=text, position=position):
                cues = split_document(document_with(text), 'new-original', 'smart', position, 11200)['document']['cues']
                self.assertEqual([c['text'] for c in cues], expected)

    def test_smart_rejects_all_grapheme_interiors_and_accepts_complete_clusters(self):
        # UTF-16 offsets: surrogate pairs, Extend, ZWJ, RI pairs, keycaps,
        # Hangul syllables, Indic conjuncts, emoji tags and skin-tone modifiers.
        for cluster in ['😀', 'a\u0301', '👩\u200d💻', '🇨🇳', '1\ufe0f\u20e3',
                        '\u1100\u1161\u11a8', 'क्\u200dष', '👍🏽', '🏴\U000e0067\U000e0062\U000e007f']:
            text = cluster + '乙'
            length = len(cluster.encode('utf-16-le')) // 2
            for position in range(1, length):
                with self.subTest(cluster=cluster, position=position), self.assertRaises(AssError):
                    split_document(document_with(text), 'new-original', 'smart', position, 11200)
            cues = split_document(document_with(text), 'new-original', 'smart', length, 11200)['document']['cues']
            self.assertEqual([c['text'] for c in cues], [cluster, '乙'])

    def test_smart_failures_preserve_input_and_require_both_valid_positions(self):
        cases = [('甲乙', p, t) for p in [None, True, 0, 2, 3, -1] for t in [11200]]
        cases += [('甲乙', 1, t) for t in [None, True, 10000, 16000, 11201, '11200']]
        cases += [(t, p, 11200) for t, p in [(' ', 1), (' 甲', 1), ('甲 ', 1),
            (r'甲\N乙', 2), (r'甲\N ', 1), (r'\N甲', 2), (r'{\b1}甲乙', 6), (r'甲\h乙', 1)]]
        cases += [('', 0, 11200)]
        for text, position, time in cases:
            doc = document_with(text); before = deepcopy(doc)
            with self.subTest(text=text, position=position, time=time), self.assertRaises(AssError):
                split_document(doc, 'new-original', 'smart', position, time)
            self.assertEqual(doc, before)

    def test_playhead_split_replaces_identity_and_changes_no_other_cues(self):
        doc = document_with()
        doc['cues'].append({**doc['cues'][0], 'id': 'new-next', 'start_ms': 16000, 'end_ms': 18000, 'text': '保留'})
        before = deepcopy(doc)
        result = split_document(doc, 'new-original', 'playhead', 13000)
        first, second, unchanged = result['document']['cues']
        self.assertEqual([(c['start_ms'], c['end_ms']) for c in [first, second]], [(10000, 13000), (13000, 16000)])
        self.assertEqual(first['text'] + second['text'], '')
        self.assertEqual(unchanged, before['cues'][1])
        for cue in [first, second]:
            self.assertEqual(UUID(cue['id'][4:]).version, 4)
        self.assertNotEqual(first['id'], second['id'])
        self.assertEqual((result['first_id'], result['second_id']), (first['id'], second['id']))
        self.assertEqual(doc, before)

    def test_text_proportion_rounds_to_existing_precision_and_keeps_all_characters(self):
        doc = document_with('今天下午我们一起去吧')
        result = split_document(doc, 'new-original', 'text', 4)['document']['cues']
        self.assertEqual([c['text'] for c in result], ['今天下午', '我们一起去吧'])
        self.assertEqual([(c['start_ms'], c['end_ms']) for c in result], [(10000, 12400), (12400, 16000)])
        doc = document_with('a bc', 0, 50)
        result = split_document(doc, 'new-original', 'text', 1)['document']['cues']
        self.assertEqual([c['text'] for c in result], ['a', ' bc'])
        self.assertEqual(result[0]['end_ms'], 10)
        self.assertEqual(result[0]['end_ms'], result[1]['start_ms'])

    def test_utf16_cursor_after_non_bmp_character(self):
        doc = document_with('今天😀下午')
        cues = split_document(doc, 'new-original', 'text', 4)['document']['cues']
        self.assertEqual([c['text'] for c in cues], ['今天😀', '下午'])
        self.assertEqual(cues[0]['end_ms'], 13600)  # Unicode characters, not UTF-16 units.
        with self.assertRaises(AssError):
            split_document(doc, 'new-original', 'text', 3)

    def test_source_metadata_survives_split_export_repeated_split_and_edits(self):
        source = Path(__file__).with_name('fixtures').joinpath('basic.ass').read_text()
        doc = parse_ass(source)
        original = doc['cues'][1]
        original['text'] = '甲乙丙丁'
        result = split_document(doc, original['id'], 'text', 2)
        first, second = result['document']['cues'][1:]
        self.assertEqual(first['source_id'], original['id'])
        self.assertEqual(second['source_id'], original['id'])
        again = split_document(result['document'], second['id'], 'text', 1)['document']
        output = serialize_ass(again)
        self.assertEqual(output.count('Emphasis,,0010,0020,0030,,'), 3)
        self.assertIn('Comment: 0,0:00:02.00', output)
        self.assertIn('; Keep this anchor', output)
        self.assertEqual(len(parse_ass(output)['cues']), 4)
        self.assertEqual(again['source'], doc['source'])

    def test_all_rejections_leave_input_untouched(self):
        cases = [('playhead', p, '') for p in [9990, 10000, 16000, 16010, 13001, True, None, '13000']]
        cases += [('playhead', 13000, t) for t in ['文本', ' ', r'\N']]
        cases += [('text', p, t) for p, t in [(0, '文本'), (2, '文本'), (-1, '文本'), (99, '文本'),
            (1, ' 文本'), (2, '文本 '), (1, r'甲\N乙'), (1, r'{\b1}甲乙'), (1, ''), (True, '甲乙'),
            (1, 'a\u0301b'), (2, '👩\u200d💻乙'), (4, '👩\u200d💻乙')]]
        for mode, position, text in cases:
            with self.subTest(mode=mode, position=position, text=text):
                doc = document_with(text)
                before = deepcopy(doc)
                with self.assertRaises(AssError):
                    split_document(doc, 'new-original', mode, position)
                self.assertEqual(doc, before)
        for text, position in [('甲乙', 1), ('甲乙丙丁丁', 1)]:
            with self.assertRaises(AssError):
                split_document(document_with(text, 0, 10), 'new-original', 'text', position)
        with self.assertRaises(AssError):
            split_document(document_with('甲乙丙丁丁', 0, 20), 'new-original', 'text', 1)
        with self.assertRaises(AssError):
            split_document(document_with(), 'deleted', 'playhead', 13000)
        with self.assertRaises(AssError):
            split_document(document_with(), 'new-original', 'unknown', 13000)

    def test_metadata_anchor_cannot_reference_missing_or_non_source_rows(self):
        for anchor in ['new-original', 'source-999999', None, []]:
            doc = document_with()
            doc['cues'][0]['source_id'] = anchor
            with self.assertRaises(AssError):
                serialize_ass(doc)

    def test_split_respects_event_and_byte_limits_without_partial_result(self):
        doc = document_with()
        doc['cues'] = [{**doc['cues'][0], 'id': f'new-{index}'} for index in range(5000)]
        before = deepcopy(doc)
        with self.assertRaises(AssError):
            split_document(doc, 'new-0', 'playhead', 13000)
        self.assertEqual(doc, before)
        doc = document_with()
        remaining = 1024 * 1024 - len(serialize_ass(doc).encode('utf-8')) - 20
        doc['source'] = doc['source'].replace('Title: CueRelay', 'Title: CueRelay' + 'x' * remaining)
        serialize_ass(doc)  # Existing snapshot itself is valid and below the limit.
        before = deepcopy(doc)
        with self.assertRaises(AssError):
            split_document(doc, 'new-original', 'playhead', 13000)
        self.assertEqual(doc, before)
