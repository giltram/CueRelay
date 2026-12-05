"""Bounded diagnostics for a rejected source file; never repairs or imports it."""
from .codec import ASCII_WHITESPACE, EVENT_FIELDS, MAX_BYTES, _fields, _inspect
from .errors import AssError

MAX_REPORT_ISSUES = 200


class _ReportFull(Exception):
    pass


def _event_locations(source):
    """Only interpret event fields after a supported, valid Format declaration."""
    section, fields, ordinal = None, None, 0
    locations = {}
    lines = source.removeprefix('\ufeff').replace('\r\n', '\n').replace('\r', '\n').split('\n')
    for line, raw in enumerate(lines, 1):
        stripped = raw.strip(ASCII_WHITESPACE)
        if stripped.startswith('['):
            section, fields = stripped, None
        if section != '[Events]' or ':' not in raw or stripped.startswith(';'):
            continue
        key, value = raw.lstrip(ASCII_WHITESPACE).split(':', 1)
        value = value.removeprefix(' ')
        if key == 'Format' and fields is None:
            try:
                fields = _fields(value, EVENT_FIELDS, line)
            except AssError:
                pass
        elif key in ('Dialogue', 'Comment'):
            ordinal += 1
            context = {'event': ordinal, 'event_type': key}
            if fields:
                parts = value.split(',', len(fields) - 1)
                if len(parts) == len(fields):
                    values = dict(zip(fields, parts))
                    context.update(start=values['Start'][:80], end=values['End'][:80], style=values['Style'][:100])
            locations[line] = context
    return locations


def rejected_source_report(source, first_error):
    """Reuse strict validators, recovering at record/tag boundaries, up to 200 issues.

    Called only after parse_ass failed. Retain failures after source inspection
    too (e.g. normalized output size). Broken records can hide further problems;
    callers must tell users to retry after fixing the reported issues.
    """
    issues, seen = [], set()

    def collect(error):
        issue = error.issue
        identity = (issue.get('line'), issue['message'])
        if identity in seen:
            return
        if len(issues) == MAX_REPORT_ISSUES:
            raise _ReportFull
        seen.add(identity)
        issues.append(dict(issue))

    collect(first_error)
    truncated = False
    try:
        _inspect(source, report=collect)
    except AssError as error:
        collect(error)
    except _ReportFull:
        truncated = True
    locations = {}
    if isinstance(source, str):
        try:
            if len(source.encode('utf-8')) <= MAX_BYTES:
                locations = _event_locations(source)
        except UnicodeError:
            pass
    for issue in issues:
        if issue.get('reason') == 'server.assContainsUnsupportedControlCharactersOrNonStandardLine':
            for line, raw in enumerate(source.replace('\r\n', '\n').replace('\r', '\n').split('\n'), 1):
                if any((ord(char) < 32 and char != '\t') or char in '\u0085\u2028\u2029' for char in raw):
                    issue['line'] = line
                    break
        issue.update(locations.get(issue.get('line'), {}))
        if issue.get('reason') in ('server.invalidAssOverride', 'server.duplicateAssLineOverride'):
            issue['tag'] = '\\' + issue['params']['tag']
    return {'issues': issues, 'truncated': truncated}
