"""Shared SRT endpoint quantization, including reference-to-empty initialization."""


def quantize_time(milliseconds):
    return (milliseconds + 5) // 10 * 10


def reference_timing(cues):
    """Copy only positive intervals; never change reference order, text or precision.

    Creation has no occupied rows. Existing-project coverage belongs to the
    browser's complete applied document, not this initialization path.
    """
    ranges = []
    for cue in cues:
        if cue['end_ms'] <= cue['start_ms']:
            continue
        start, end = quantize_time(cue['start_ms']), quantize_time(cue['end_ms'])
        if end > start:
            ranges.append({'start_ms': start, 'end_ms': end})
    return sorted(ranges, key=lambda cue: (cue['start_ms'], cue['end_ms']))
