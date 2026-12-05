from pathlib import Path
from unittest import TestCase

from . import AssError, parse_ass, rejected_source_report
from .source_report import MAX_REPORT_ISSUES

BASIC = (Path(__file__).parent / 'fixtures/basic.ass').read_text()
HEADER = BASIC.split('; Keep this anchor')[0]


def event(text, *, kind='Dialogue', start='0:00:01.20', style='Default', effect=''):
    return f'{kind}: 0,{start},0:00:03.40,{style},,0,0,0,{effect},{text}\n'


def report(source):
    try:
        parse_ass(source)
    except AssError as error:
        return rejected_source_report(source, error)
    raise AssertionError('Fixture must be rejected')


class SourceReportTests(TestCase):
    def test_all_tags_and_comment_locations_with_original_line_endings(self):
        source = HEADER + '; anchor\n' + event(r'{\move(1,2,3,4)\k20}甲{\t(\fs40)}乙') + event(r'{\clip(1,2,3,4)}注释', kind='Comment')
        expected_line = len(HEADER.splitlines()) + 2
        for newline in ('\n', '\r\n', '\r'):
            with self.subTest(newline=newline):
                result = report('\ufeff' + source.replace('\n', newline))
                issues = result['issues']
                self.assertFalse(result['truncated'])
                self.assertEqual([i['line'] for i in issues], [expected_line] * 4 + [expected_line + 1])
                self.assertEqual([i['tag'] for i in issues], [r'\move(1,2,3,4)', r'\k20', r'\t(', r'\fs40)', r'\clip(1,2,3,4)'])
                self.assertEqual([i['event'] for i in issues], [1, 1, 1, 1, 2])
                self.assertEqual(issues[-1]['event_type'], 'Comment')
                self.assertEqual((issues[0]['start'], issues[0]['end'], issues[0]['style']), ('0:00:01.20', '0:00:03.40', 'Default'))

    def test_reports_independent_records_and_deferred_missing_styles(self):
        source = HEADER + event('bad time', start='00:00:01.20') + event('effect', effect='Scroll up') + event('style', style='Missing') + event(r'{\b2\pos(0,0)\pos(1,1)}bad params')
        issues = report(source)['issues']
        self.assertEqual({i['event'] for i in issues}, {1, 2, 3, 4})
        self.assertTrue(any(i.get('tag') == r'\b2' for i in issues))
        self.assertTrue(any(i.get('reason') == 'server.anEventReferencesAMissingStyleValue' for i in issues))
        self.assertTrue(any(i.get('reason') == 'server.duplicateAssLineOverride' for i in issues))

    def test_invalid_style_does_not_invent_missing_style_errors_for_its_references(self):
        source = BASIC.replace('Local Test Font,28,', 'Local Test Font,NaN,').replace('你好，世界', r'{\k20}你好，世界')
        issues = report(source)['issues']
        self.assertTrue(any(i.get('reason') == 'server.invalidStyleNumberValueUseAsciiDecimalDigits' for i in issues))
        self.assertTrue(any(i.get('tag') == r'\k20' for i in issues))
        self.assertFalse(any(i.get('reason') == 'server.anEventReferencesAMissingStyleValue' for i in issues))

    def test_reordered_format_maps_times_and_style_without_splitting_text_commas(self):
        source = HEADER.replace('Layer, Start, End, Style, Name', 'Layer, Style, End, Start, Name')
        source += 'Dialogue: 0,Default,0:00:03.40,0:00:01.20,,0,0,0,,{\\k20}hello, comma\n'
        issue = report(source)['issues'][0]
        self.assertEqual((issue['start'], issue['end'], issue['style']), ('0:00:01.20', '0:00:03.40', 'Default'))

    def test_broken_records_and_sections_do_not_hide_later_events(self):
        source = HEADER.split('[Events]')[0] + '[Fonts]\nfontname: test\ndata\n'
        source += '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
        source += 'Dialogue: broken\n' + event(r'{\k20}late')
        issues = report(source)['issues']
        self.assertTrue(any(i.get('tag') == r'\k20' for i in issues))
        self.assertFalse(any(i.get('line') == source.splitlines().index('data') + 1 for i in issues))

    def test_report_budget_marks_truncation_only_when_another_issue_exists(self):
        for count in (MAX_REPORT_ISSUES, MAX_REPORT_ISSUES + 1, 5000):
            with self.subTest(count=count):
                result = report(HEADER + event(r'{\k20}bad') * count)
                self.assertEqual(len(result['issues']), MAX_REPORT_ISSUES)
                self.assertEqual(result['truncated'], count > MAX_REPORT_ISSUES)

    def test_global_source_errors_and_post_parse_size_failure(self):
        for source in (None, '\ud800', 'x' * (1024 * 1024 + 1)):
            with self.subTest(source_type=type(source)):
                self.assertEqual(len(report(source)['issues']), 1)
        issue = report(HEADER + event('bad\u2028line'))['issues'][0]
        self.assertEqual(issue['line'], len(HEADER.splitlines()) + 1)
        source = HEADER + ';' + 'x' * (1024 * 1024 - len(HEADER.encode()) - 1)
        self.assertIn('1MiB', report(source)['issues'][0]['message'])
