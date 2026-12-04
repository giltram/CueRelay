import { defaultQcRules } from '../contracts/qc-rules';
import { describe, expect, it } from 'vitest';
import type { AssDocument, Cue } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { subtitleCharacterCount, visibleSubtitleText } from '../subtitle-model/text-statistics';
import { checkSubtitles } from './check-subtitles';
import { applyLanguage, formatMessage } from '../i18n';

const cue = (patch: Partial<Cue> = {}): Cue => ({ id: 'new-one', start_ms: 1000, end_ms: 3000, text: '正常字幕', style_id: 'Dialogue', ...patch });
const document = (...cues: Cue[]): AssDocument => ({ schema_version: 2, source: '', styles: ['Default', 'Dialogue', 'Other'].map(testStyle), script: testScript, cues });
const types = (doc: AssDocument) => checkSubtitles(doc).map(issue => issue.type);

describe('subtitle QC', () => {
  it.each(['editing', 'export'] as const)('warns about the current Default style name during %s', phase => {
    const doc = document(cue({ style_id: 'style-uuid' }));
    doc.styles = [{ ...testStyle('Default'), id: 'style-uuid' }];
    const before = structuredClone(doc);
    expect(checkSubtitles(doc, { phase })).toMatchObject([
      { type: 'default-style', severity: 'warning', cueIds: ['new-one'] },
    ]);
    expect(doc).toEqual(before);
    expect(checkSubtitles({ ...doc, styles: [{ ...doc.styles[0], name: 'Dialogue' }] }, { phase })).toEqual([]);
  });
  it('uses the assigned style name rather than its ID, source name, or an unused Default style', () => {
    expect(checkSubtitles(document(cue()))).toEqual([]);
    const doc = document(cue({ style_id: 'Default' }));
    doc.styles = [{ ...testStyle('Default'), name: 'Dialogue' }];
    expect(checkSubtitles(doc)).toEqual([]);
    expect(types({ ...doc, styles: [] })).toEqual(['missing-style']);
  });
  it('counts transparent text while ignoring static override parameters', () => {
    const text = '{\\an7\\pos(20,30)\\c&HFF&\\alpha&HFF&}甲乙{\\r}丙丁';
    expect(visibleSubtitleText(text)).toBe('甲乙丙丁');
    expect(subtitleCharacterCount(text)).toBe(4);
    expect(types(document(cue({ text })))).toEqual([]);
    expect(types(document(cue({ text: '{\\an7\\pos(20,30)\\alpha&HFF&\\r}' })))).toEqual(['empty-text']);
  });
  it('has no false positives for normal subtitles, supported formatting, or an empty project', () => {
    expect(checkSubtitles(document())).toEqual([]);
    expect(checkSubtitles(document(cue(), cue({ id: 'new-two', start_ms: 3200, end_ms: 5200, text: '{\\i1}第二条{\\i0}\\NHello' })), { videoDurationMs: 6000 })).toEqual([]);
  });
  it.each([[3000, 2000], [-10, 2000], [1001, 3000], [NaN, 3000], [0, Infinity], [0, 36_000_000]])('reports invalid interval %s–%s without meaningless duration or CPS', (start_ms, end_ms) => {
    expect(types(document(cue({ start_ms, end_ms })))).toEqual(['invalid-time']);
  });
  it('warns about zero duration without invalid-time errors or non-finite CPS', () => {
    for (const text of ['', '待调整']) {
      const issues = checkSubtitles(document(cue({ end_ms: 1000, text })), { phase: 'export' });
      expect(issues).toContainEqual(expect.objectContaining({ type: 'duration-short', severity: 'warning', measurements: { durationMs: 0 } }));
      expect(issues.some(issue => issue.severity === 'error' || issue.type === 'high-cps')).toBe(false);
      expect(issues.flatMap(issue => Object.values(issue.measurements)).every(Number.isFinite)).toBe(true);
    }
  });
  it('reports short/long duration and precise CPS with measured values', () => {
    const issues = checkSubtitles(document(cue({ end_ms: 1100, text: '这句话太快了' })));
    expect(issues.find(issue => issue.type === 'duration-short')?.measurements.durationMs).toBe(100);
    expect(issues.find(issue => issue.type === 'high-cps')?.measurements.cps).toBe(60);
    expect(types(document(cue({ end_ms: 9000 })))).toEqual(['duration-long']);
    expect(types(document(cue({ end_ms: 1500, text: '字'.repeat(10) })))).toEqual([]);
    const fractional = checkSubtitles(document(cue({ end_ms: 1990, text: '字'.repeat(20) })));
    expect(fractional.find(issue => issue.type === 'high-cps')?.measurements.cps).toBeCloseTo(20.202);
  });
  it('treats empty axes as editing info and export warning, never errors', () => {
    const doc = document(cue({ text: '{\\b1}\\N\\h　{\\b0}' }));
    expect(checkSubtitles(doc)).toMatchObject([{ type: 'empty-text', severity: 'info' }]);
    expect(checkSubtitles(doc, { phase: 'export' })).toMatchObject([{ type: 'empty-text', severity: 'warning' }]);
    expect(types(document(cue({ text: '！？' })))).toEqual([]);
  });
  it('allows touching cues, small overlaps and different-style overlays', () => {
    for (const next of [cue({ id: 'new-next', start_ms: 3000, end_ms: 5000 }),
      cue({ id: 'new-next', start_ms: 2900, end_ms: 4900 }),
      cue({ id: 'new-next', start_ms: 2500, end_ms: 4500 }), // exactly 25%
      cue({ id: 'new-next', start_ms: 1500, end_ms: 3500, style_id: 'Other' })]) {
      expect(types(document(cue(), next))).not.toContain('overlap');
    }
  });
  it('reports substantial same-style overlap as a warning, including nested intervals', () => {
    const issues = checkSubtitles(document(cue(), cue({ id: 'new-two', start_ms: 2000, end_ms: 4000 })));
    expect(issues.find(issue => issue.type === 'overlap')).toMatchObject({ cueIds: ['new-one', 'new-two'], severity: 'warning', measurements: { overlapMs: 1000, overlapRatio: .5 } });
    expect(types(document(cue({ end_ms: 6000 }), cue({ id: 'new-two', start_ms: 2000, end_ms: 3000 })))).toContain('overlap');
  });
  it('uses known video duration without clipping subtitles, ignoring unknown duration', () => {
    const doc = document(cue());
    expect(checkSubtitles(doc, { videoDurationMs: 2500 })).toMatchObject([{ type: 'outside-video', severity: 'warning', measurements: { excessMs: 500 } }]);
    for (const videoDurationMs of [null, 0, NaN, Infinity]) expect(checkSubtitles(doc, { videoDurationMs })).toEqual([]);
    expect(doc.cues[0].end_ms).toBe(3000);
  });
  it('counts Chinese, English, line breaks, ASS blocks, punctuation, emoji and combining sequences', () => {
    expect(subtitleCharacterCount('你好世界')).toBe(4);
    expect(subtitleCharacterCount('Hello, world!')).toBe(10);
    expect(subtitleCharacterCount('{\\b1\\i1}你{\\b0}好\\N世\\n界\\h！')).toBe(4);
    expect(subtitleCharacterCount('e\u0301👨‍👩‍👧‍👦👍🏽中')).toBe(4);
    expect(visibleSubtitleText('a\\Nb\\nc\\hd')).toBe('a b c d');
  });
  it('flags long text at a centralized configurable threshold', () => {
    expect(types(document(cue({ text: '字'.repeat(17) })))).toContain('text-long');
    expect(checkSubtitles(document(cue({ text: '字'.repeat(26) })), { thresholds: { maximumCharacters: 25 } })).toMatchObject([{ type: 'text-long', measurements: { weightedLength: 26, lineNumber: 1 } }]);
  });
  it.each(['editing', 'export'] as const)('uses the default weighted limit of 16 per explicit line during %s', phase => {
    for (const text of ['字'.repeat(16), 'A'.repeat(32), '字'.repeat(16) + '\\N' + 'A'.repeat(32)]) {
      expect(checkSubtitles(document(cue({ text })), { phase }).some(issue => issue.type === 'text-long')).toBe(false);
    }
    for (const [text, weightedLength] of [['字'.repeat(17), 17], ['A'.repeat(33), 16.5]] as const) {
      expect(checkSubtitles(document(cue({ text })), { phase }).find(issue => issue.type === 'text-long')).toMatchObject({
        severity: 'warning', measurements: { weightedLength, lineNumber: 1 },
      });
    }
  });
  it('only warns about nearby exact visible repeats with the same style', () => {
    const first = cue({ text: '{\\i1}你好{\\i0}\\N世界' });
    expect(types(document(first, cue({ id: 'new-next', start_ms: 3000, end_ms: 5000, text: '你好 世界' })))).toContain('repeated-text');
    for (const patch of [{ start_ms: 4010, end_ms: 6010 }, { style_id: 'Other' }, { text: '你好，世界' }, { text: '你好 WORLD' }]) {
      expect(types(document(first, cue({ id: 'new-next', start_ms: 3000, end_ms: 5000, text: '你好 世界', ...patch })))).not.toContain('repeated-text');
    }
  });
  it('reports missing styles and merges actual codec failures without duplicate rules', () => {
    const doc = document(cue({ style_id: 'missing' }));
    const issues = checkSubtitles(doc, { formatIssues: [{ code: 'unsupported_or_invalid_ass', type: 'missing-style', cue_id: 'new-one', message: '样式不存在' }] });
    expect(issues).toHaveLength(1); expect(issues[0].severity).toBe('error');
    expect(checkSubtitles(document(cue()), { formatIssues: [{ code: 'unsupported_or_invalid_ass', type: 'unsupported-ass', cue_id: 'new-one', message: '不支持的标签' }] })).toMatchObject([{ type: 'unsupported-ass', cueIds: ['new-one'] }]);
    expect(checkSubtitles(document(), { formatIssues: [{ code: 'unsupported_or_invalid_ass', type: 'unsupported-ass', message: '文档超限', line: 8 }] })).toMatchObject([{ cueIds: [], measurements: { sourceLine: 8 } }]);
  });
  it('uses stable cue IDs after sorting and reflects immutable edits and deletions immediately', () => {
    const short = cue({ end_ms: 1100, text: '快' }), doc = document(short);
    const before = structuredClone(doc), issue = checkSubtitles(doc)[0];
    expect(checkSubtitles(document(cue({ id: 'new-earlier', start_ms: 0, end_ms: 800 }), short)).find(next => next.type === issue.type)?.id).toBe(issue.id);
    expect(checkSubtitles(document({ ...short, end_ms: 3000 }))).toEqual([]);
    expect(checkSubtitles(document())).toEqual([]);
    expect(doc).toEqual(before);
  });
  it('handles 5000 subtitles without mutating or reordering the snapshot', () => {
    const cues = Array.from({ length: 5000 }, (_, index) => cue({ id: `new-${index}`, start_ms: index * 2500, end_ms: index * 2500 + 2000, text: `字幕 ${index}` })).reverse();
    const doc = document(...cues), first = doc.cues[0];
    expect(checkSubtitles(doc)).toEqual([]);
    expect(doc.cues[0]).toBe(first);
  });
});

it.each(['editing', 'export'] as const)('checks each explicit line with configured weights during %s without changing CPS', phase => {
  const rules = structuredClone(defaultQcRules);
  rules.thresholds.maximumCharacters = 3;
  const doc = document(cue({ text: '中AAA\\NABCD\\n中文AA！' }));
  const before = structuredClone(doc);
  const issue = checkSubtitles(doc, { rules, phase }).find(issue => issue.type === 'text-long');
  expect(issue).toMatchObject({ severity: 'warning', measurements: { weightedLength: 4, lineNumber: 3, fullWidthCharacters: 3, halfWidthCharacters: 2, overlongLines: 1 } });
  applyLanguage('zh-CN');
  expect(formatMessage(issue?.message)).toContain('第 3 行 4');
  expect(formatMessage(issue?.message)).not.toContain('第 1 行');
  expect(checkSubtitles(document(cue({ text: 'ABCDEF\\NABCDEF' })), { rules, phase }).some(issue => issue.type === 'text-long')).toBe(false);
  rules.thresholds.halfWidthCharacterWeight = 1;
  const changed = checkSubtitles(doc, { rules, phase }).find(issue => issue.type === 'text-long');
  expect(changed?.id).toBe(issue?.id);
  expect(changed?.measurements.overlongLines).toBe(3);
  applyLanguage('en');
  expect(formatMessage(changed?.message)).toContain('Text line 1: 4');
  expect(formatMessage(changed?.message)).toContain('Text line 2: 4');
  applyLanguage('zh-CN');
  rules.thresholds.maximumCps = 1;
  const cps = checkSubtitles(doc, { rules }).find(issue => issue.type === 'high-cps')?.measurements.cps;
  rules.thresholds.fullWidthCharacterWeight = 100; rules.thresholds.halfWidthCharacterWeight = 100;
  expect(checkSubtitles(doc, { rules }).find(issue => issue.type === 'high-cps')?.measurements.cps).toBe(cps);
  rules.enabled['text-long'] = false;
  expect(checkSubtitles(doc, { rules }).some(issue => issue.type === 'text-long')).toBe(false);
  expect(doc).toEqual(before);
});

it('applies project advisory switches and thresholds without disabling invariants', () => {
  const rules = structuredClone(defaultQcRules);
  for (const key of Object.keys(rules.enabled) as (keyof typeof rules.enabled)[]) rules.enabled[key] = false;
  const doc = document(cue({ start_ms: 1, style_id: 'missing', text: '' }));
  expect(checkSubtitles(doc, { rules }).map(issue => issue.type)).toEqual(['invalid-time', 'missing-style']);
  expect(checkSubtitles(document(cue()), { rules, formatIssues: [{ code: 'bad', type: 'unsupported-ass', message: 'bad' }] }).map(issue => issue.type)).toEqual(['unsupported-ass']);
  rules.enabled['duration-short'] = true; rules.thresholds.minimumDurationMs = 2500;
  expect(checkSubtitles(document(cue()), { rules }).map(issue => issue.type)).toEqual(['duration-short']);
});
it('uses default weights for an older in-memory rules snapshot', () => {
  const rules = structuredClone(defaultQcRules);
  const thresholds: Partial<typeof rules.thresholds> = rules.thresholds;
  delete thresholds.fullWidthCharacterWeight;
  delete thresholds.halfWidthCharacterWeight;
  rules.thresholds.maximumCharacters = 3;
  expect(checkSubtitles(document(cue({ text: '中AAAAA' })), { rules })).toMatchObject([
    { type: 'text-long', measurements: { weightedLength: 3.5 } },
  ]);
});
it('checks positive sub-threshold gaps only for globally adjacent same-style valid cues', () => {
  const rules = structuredClone(defaultQcRules); rules.enabled['short-gap'] = true;
  for (const gap of [-200, 0, 10, 90, 100, 110]) {
    const next = cue({ id: 'two', start_ms: 3000 + gap, end_ms: 5000 + gap, text: '第二行' });
    const issues = checkSubtitles(document(next, cue()), { rules });
    expect(issues.some(issue => issue.type === 'short-gap')).toBe(gap > 0 && gap < 100);
  }
  expect(checkSubtitles(document(cue(), cue({ id: 'other', style_id: 'Other', start_ms: 3010 }), cue({ id: 'three', start_ms: 3050 })), { rules }).some(issue => issue.type === 'short-gap')).toBe(false);
  expect(checkSubtitles(document(cue(), cue({ id: 'two', start_ms: 3011 })), { rules }).some(issue => issue.type === 'short-gap')).toBe(false);
});
it.each(['editing', 'export'] as const)('shares new text rules and original evidence during %s', phase => {
  const rules = structuredClone(defaultQcRules); rules.enabled.terminology = true;
  const doc = document(cue({ text: '{\\i1}艾倫{\\i0}' }));
  const before = structuredClone(doc);
  expect(checkSubtitles(doc, { rules, phase, terms: [{ translation: '艾伦', non_recommended: ['艾倫'] }] })).toMatchObject([{ type: 'terminology', severity: 'warning', evidence: [{ start: 5, evidence: '艾倫', recommendation: '艾伦' }] }]);
  expect(doc).toEqual(before);
});
