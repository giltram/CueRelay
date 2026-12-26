import { afterEach, expect, it, vi } from 'vitest';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import type { BatchOperation } from '../contracts/batch-edit';
import { DiagnosticRecorder } from '../diagnostics/recorder';
import { byteSize, LIMITS, type Fence, type StoredEvent } from '../diagnostics/schema';
import { shiftCueTimes } from '../subtitle-model/time-shift';
import { createHistory, record, undo, redo, type EditState } from './edit-history';
import { EditDiagnostics, prepareBatchOperation } from './edit-diagnostics';
import { replaceCueText } from './cue-replacement';
import { adoptHistoryStyles } from './history-styles';

const state = (count = 5000, text = '旧 旧'): EditState => ({ document: {
  schema_version: 2, source: 'private ASS source', script: testScript, styles: [testStyle('s')],
  cues: Array.from({ length: count }, (_, i) => ({ id: `cue-${i}`, text, start_ms: i * 10, end_ms: i * 10 + 100, style_id: 's' })),
}, selectedId: 'cue-0', startText: '', endText: '' });
function shifted(before: EditState, operationId = 'batch-a') {
  const result = shiftCueTimes(before.document!, 'all', 10);
  if (!('document' in result) || !result.change) throw Error('fixture');
  return { after: { ...before, document: result.document }, batch: { operationId, change: result.change } };
}
function recorder() {
  let rows: StoredEvent[] = [];
  const fence: Fence = { owner: '1', epoch: 'test' };
  return new DiagnosticRecorder({ identify: async () => fence, check: async () => true,
    batch: async (_, incoming) => { rows = [...new Map([...rows, ...incoming].map(row => [row.id, row])).values()]; return { events: rows, evicted: 0 }; } });
}
afterEach(() => vi.useRealTimers());

it('exports pending ordinary input, save error, 5000-row batch and undo in order with bounded samples', async () => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  log.addFlusher(() => observer.flush());
  const before = state(), edited = { ...before, document: { ...before.document!, cues: before.document!.cues.map((cue, i) => i ? cue : { ...cue, text: '普通修改' }) } };
  observer.observe(before, edited, 'input');
  // Error ordering remains its actual record order; the pending edit flushes at the next boundary.
  observer.flush(); log.record('workspace', 'save', 'error', { reason: 'save_failed' });
  const { after, batch } = shifted(edited);
  observer.observe(edited, after, null, 'edit', batch);
  observer.observe(after, edited, null, 'undo', batch);
  const result = await log.collect();
  expect(result.events.map(e => e.action)).toEqual(['edit', 'save', 'batch_edit', 'undo']);
  const batches = result.events.filter(e => e.data.batch);
  expect(batches).toHaveLength(2);
  for (const event of batches) {
    expect(event.data.operationId).toBe('batch-a');
    expect(event.data.batch).toMatchObject({ affectedCueCount: 5000, sampledCueCount: 8, omittedCueCount: 4992, kind: 'time_shift', offsetMs: 10 });
    expect(event.data.batch!.samples.map(s => s.cueId)).toEqual(['cue-0', 'cue-714', 'cue-1428', 'cue-2142', 'cue-2857', 'cue-3571', 'cue-4285', 'cue-4999']);
    expect(byteSize(event)).toBeLessThanOrEqual(8192); expect(event.truncated).toBeUndefined();
  }
  expect(JSON.stringify(result)).not.toContain('private ASS source');
});

it('flushes pending input before a batch and does not inspect document internals on the batch path', () => {
  const emit = vi.fn(), observer = new EditDiagnostics(emit), before = state(1), edited = state(1, '普通编辑');
  observer.observe(before, edited, 'input');
  const { batch } = shifted(edited);
  const opaque = Object.defineProperty({ ...edited }, 'document', { get() { throw Error('full diff forbidden'); } });
  observer.observe(edited, opaque, null, 'edit', batch);
  expect(emit.mock.calls.map(call => call[0])).toEqual(['edit', 'batch_edit']);
});

it('associates actual past/future steps across interleaved batches, ordinary edits, branching, style adoption and baseline reset', () => {
  const initial = state(2); let history = createHistory(initial, 3);
  const a = shifted(initial, 'a'); history = record(history, a.after, null, a.batch);
  const ordinary = { ...a.after, startText: 'draft' }; history = record(history, ordinary);
  const b = shifted(ordinary, 'b'); history = record(history, b.after, null, b.batch);
  expect(history.past.map(step => step.batch?.operationId)).toEqual(['a', undefined, 'b']);
  history = adoptHistoryStyles(history, { ...history.present.document!, styles: [{ ...testStyle('s'), name: 'updated' }] });
  for (const id of ['b', undefined, 'a']) { expect(history.past.at(-1)?.batch?.operationId).toBe(id); history = undo(history); }
  for (const id of ['a', undefined, 'b']) { expect(history.future.at(-1)?.batch?.operationId).toBe(id); history = redo(history); }
  history = undo(history); history = record(history, { ...history.present, endText: 'branch' });
  expect(history.future).toHaveLength(0); expect(redo(history).present).toBe(history.present);
  history = createHistory(history.present); expect(history.past).toHaveLength(0); expect(history.future).toHaveLength(0);
});

it('counts actual changed cues separately from replacement occurrences, retaining all small samples and excluding single replacement', () => {
  const before = state(3, '旧 旧'); before.document!.cues[1].text = '其它';
  const all = replaceCueText(before.document!, { query: '旧', replacement: '新', target: 'all' });
  expect(all).toMatchObject({ count: 4, change: { affectedCueCount: 2, replacementCount: 4, samples: [
    { cueId: 'cue-0', beforeText: '旧 旧', afterText: '新 新' }, { cueId: 'cue-2', beforeText: '旧 旧', afterText: '新 新' },
  ] } });
  for (const query of ['不存在', '旧']) {
    const result = replaceCueText(before.document!, { query, replacement: query, target: 'all' });
    expect(result).toEqual({ document: before.document, count: 0 });
  }
  expect(replaceCueText(before.document!, { query: '旧', replacement: '{', target: 'all' })).toEqual({ reason: 'invalid-input' });
  expect(replaceCueText(before.document!, { query: '旧', replacement: '新', target: { cueId: 'cue-0', start: 0, source: '旧 旧' } })).not.toHaveProperty('change');
});

it('bounds long multibyte and escaped JSON, redacts credentials, and keeps counts/parameters across real retention', async () => {
  const log = recorder(); await log.identify(1);
  const before = state(5000, 'token=secret Bearer private /Users/alice/file ' + '\u0001中🙂'.repeat(5000));
  const result = replaceCueText(before.document!, { query: 'not present', replacement: '', target: 'all' });
  expect(result).toMatchObject({ count: 0 });
  // Command description deliberately includes hostile extra payload and very long fields.
  const batch: BatchOperation = { operationId: 'long', change: { kind: 'replace_all', query: 'token=secret ' + '中'.repeat(9000), replacement: 'Bearer private ' + '🙂'.repeat(9000),
    affectedCueCount: 5000, replacementCount: 10000,
    samples: before.document!.cues.slice(0, 8).map(cue => ({ cueId: cue.id, beforeText: cue.text, afterText: cue.text + '新', source: 'private source' })),
  } };
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  observer.observe(before, { ...before }, null, 'edit', batch);
  let report = await log.collect(), event = report.events[0];
  expect(byteSize(event)).toBeLessThanOrEqual(8192);
  expect(event.data.batch).toMatchObject({ affectedCueCount: 5000, replacementCount: 10000, safetyTruncated: true });
  expect(event.data.reason).toBeUndefined();
  expect(event.data.batch!.sampledCueCount + event.data.batch!.omittedCueCount).toBe(5000);
  expect(JSON.stringify(event)).not.toMatch(/secret|private|alice/);
  expect(report.coverage.evicted).toBe(0);
  for (let i = 0; i < LIMITS.events; i++) log.record('app', 'ordinary', 'success');
  report = await log.collect(); expect(report.events).toHaveLength(LIMITS.events); expect(report.coverage.evicted).toBeGreaterThan(0);
  expect(report.events.some(e => e.data.operationId === 'long')).toBe(false);
  // Undo still describes the operation even after the original record is gone.
  observer.observe(before, { ...before }, null, 'undo', batch);
  event = (await log.collect()).events.at(-1)!;
  expect(event.data.operationId).toBe('long'); expect(event.data.batch).toMatchObject({ direction: 'undo', kind: 'replace_all', affectedCueCount: 5000 });
});

it('reduces sample count only after shortening texts when escaped parameters consume the wire budget', async () => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(8), samples = Array.from({ length: 8 }, (_, i) => ({ cueId: '\u0001'.repeat(99) + i,
    beforeText: '\u0001'.repeat(512), afterText: '\u0002'.repeat(512) }));
  observer.observe(before, { ...before }, null, 'edit', { operationId: 'escaped', change: {
    kind: 'replace_all', query: '\u0001'.repeat(256), replacement: '\u0002'.repeat(256), replacementCount: 80, affectedCueCount: 8, samples,
  } });
  const event = (await log.collect()).events[0];
  expect(byteSize(event)).toBeLessThanOrEqual(8192);
  expect(event.data.batch).toMatchObject({ kind: 'replace_all', query: '\u0001'.repeat(256), replacement: '\u0002'.repeat(256),
    replacementCount: 80, affectedCueCount: 8, sampleBudgetReduced: true, safetyTruncated: true });
  expect(event.data.batch!.sampledCueCount).toBeLessThan(8);
  expect(event.data.batch!.sampledCueCount + event.data.batch!.omittedCueCount).toBe(8);
  expect(event.data.batch!.samples.at(-1)?.cueId).toBe(samples.at(-1)!.cueId);
});


it('retains bounded safe history metadata without event-only fields or mutable document references', () => {
  const input = { kind: 'replace_all' as const, query: 'token=secret ' + '中'.repeat(9000), replacement: '新'.repeat(9000),
    replacementCount: 2, affectedCueCount: 1, samples: [{ cueId: 'row', beforeText: 'Bearer private ' + '中'.repeat(9000), afterText: '新'.repeat(9000) }] };
  const batch = prepareBatchOperation(input)!;
  expect(batch.operationId).toBeTruthy(); expect(batch.safetyTruncated).toBe(true);
  expect(batch.change).not.toHaveProperty('direction'); expect(batch.change).not.toHaveProperty('sampledCueCount');
  expect(JSON.stringify(batch)).not.toMatch(/secret|private/);
  if (batch.change.kind !== 'replace_all') throw Error('fixture');
  expect(batch.change.query.length).toBeLessThanOrEqual(256); expect(batch.change.samples[0].beforeText.length).toBeLessThanOrEqual(512);
  expect(input.samples[0].beforeText.length).toBeGreaterThan(9000);
});

it.each([
  ['same row', ['token=REVIEW-token note REVIEW-token=blue OLD'], true],
  ['unsampled source', Array.from({ length: 20 }, (_, i) => i === 1
    ? 'token=REVIEW-token OLD' : 'note REVIEW-token=blue OLD'), true],
  ['ordinary text', ['note REVIEW-token OLD'], false],
] as const)('projects a credential repeated across a retained assignment label in history: %s', (_, texts, hidden) => {
  const before = state(texts.length);
  before.document!.cues.forEach((cue, i) => { cue.text = texts[i]; });
  const result = replaceCueText(before.document!, { query: 'OLD', replacement: 'NEW', target: 'all' });
  if (!('change' in result) || !result.change) throw Error('missing replacement');
  const batch = prepareBatchOperation(result.change)!;
  const history = record(createHistory(before), { ...before, document: result.document }, null, batch);
  expect(history.present.document!.cues.map(cue => cue.text)).toEqual(texts.map(text => text.replace('OLD', 'NEW')));
  expect(undo(history).present).toBe(before);
  expect(redo(undo(history)).past.at(-1)?.batch).toBe(batch);
  expect(batch.change).toMatchObject({ query: hidden ? '[redacted]' : 'OLD', replacement: hidden ? '[redacted]' : 'NEW',
    replacementCount: texts.length, affectedCueCount: texts.length });
  if (batch.change.kind !== 'replace_all') throw Error('missing replacement samples');
  expect(batch.change.samples[0]).toEqual({ cueId: 'cue-0', beforeText: hidden ? '[redacted]' : texts[0],
    afterText: hidden ? '[redacted]' : texts[0].replace('OLD', 'NEW') });
  if (texts.length > 8) expect(batch.change.samples.some(sample => sample.cueId === 'cue-1')).toBe(false);
});

it.each(['sampled', 'unsampled', 'new-sensitive'])('redacts contextual parameters through real transform, history and export: %s', async scenario => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(20, 'reviewOld ordinary');
  const secretIndex = scenario === 'unsampled' ? 1 : 0;
  if (scenario !== 'new-sensitive') before.document!.cues[secretIndex].text = 'token=reviewOld';
  const replacement = scenario === 'new-sensitive' ? 'token=reviewNew' : 'reviewNew';
  const result = replaceCueText(before.document!, { query: 'reviewOld', replacement, target: 'all' });
  if (!('document' in result) || !result.change) throw Error('fixture');
  const batch = prepareBatchOperation(result.change)!;
  expect(batch.change).toMatchObject({ query: '[redacted]', replacement: '[redacted]' });
  if (scenario === 'unsampled') expect(batch.change.samples.map(s => s.cueId)).not.toContain('cue-1');
  let history = record(createHistory(before), { ...before, document: result.document }, null, batch);
  observer.observe(before, history.present, null, 'edit', history.past.at(-1)!.batch);
  for (const direction of ['undo', 'redo'] as const) {
    const previous = history.present;
    const step = direction === 'undo' ? history.past.at(-1)! : history.future.at(-1)!;
    history = direction === 'undo' ? undo(history) : redo(history);
    observer.observe(previous, history.present, null, direction, step.batch);
  }
  const exported = await log.collect();
  expect(exported.events.map(e => e.data.batch?.direction)).toEqual(['apply', 'undo', 'redo']);
  expect(new Set(exported.events.map(e => e.data.operationId)).size).toBe(1);
  expect(exported.events.every(e => e.data.batch?.kind === 'replace_all' && e.data.batch.replacementCount === 20)).toBe(true);
  for (const event of exported.events) {
    expect(event.data.batch).toMatchObject({ query: '[redacted]', replacement: '[redacted]', affectedCueCount: 20 });
    expect(JSON.stringify(event)).not.toMatch(/review(?:Old|New)/);
  }
});

it('never exports either fictitious credential marker in apply, undo or redo', async () => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(1, 'token=REVIEW_OLD_MARKER');
  const result = replaceCueText(before.document!, { query: 'REVIEW_OLD_MARKER', replacement: 'REVIEW_NEW_MARKER', target: 'all' });
  if (!('document' in result) || !result.change) throw Error('fixture');
  const batch = prepareBatchOperation(result.change)!;
  const after = { ...before, document: result.document };
  for (const direction of ['edit', 'undo', 'redo']) observer.observe(before, after, null, direction, batch);
  expect(JSON.stringify(await log.collect())).not.toMatch(/REVIEW_(?:OLD|NEW)_MARKER/);
});

it('redacts a JWT crossing the sample boundary before storing apply, undo and redo', async () => {
  const prefix = `OLD ${'🙂'.repeat(240)}xxxxx `;
  const jwt = 'eyJFAKE_HEADER.SYNTHETIC_PAYLOAD.signature';
  expect(prefix.length + jwt.length).toBe(532);
  const replacement = replaceCueText(state(1, prefix + jwt).document!, { query: 'OLD', replacement: 'NEW', target: 'all' });
  if (!('document' in replacement) || !replacement.change) throw Error('fixture');
  expect(replacement.document.cues[0].text).toBe(prefix.replace('OLD', 'NEW') + jwt);
  const before = state(1, prefix + jwt);
  const after = { ...before, document: replacement.document };
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  let history = record(createHistory(before), after, null, prepareBatchOperation(replacement.change));
  const batch = history.past.at(-1)!.batch!;
  const sample = { cueId: 'cue-0', beforeText: `${prefix}[credential]`, afterText: `${prefix.replace('OLD', 'NEW')}[credential]` };
  expect(batch.safetyTruncated).toBe(true);
  expect(batch.change).toMatchObject({ query: 'OLD', replacement: 'NEW', samples: [sample] });
  observer.observe(before, history.present, null, 'edit', batch);
  history = undo(history);
  observer.observe(after, history.present, null, 'undo', history.future.at(-1)!.batch);
  history = redo(history);
  observer.observe(before, history.present, null, 'redo', history.past.at(-1)!.batch);
  const report = await log.collect();
  expect(report.events.map(event => event.data.batch?.direction)).toEqual(['apply', 'undo', 'redo']);
  for (const event of report.events) expect(event.data.batch?.samples).toEqual([sample]);
  expect(JSON.stringify(report)).not.toMatch(/FAKE_HEADER|SYNTHETIC_PAYLOAD/);
});

it.each([256, 512])('redacts quoted credentials crossing the %i-unit prefix', async limit => {
  const marker = 'REVIEW_QUOTED_MARKER';
  const quoted = `password="first ${marker} ${'x'.repeat(limit)}" ordinary`;
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(1, quoted);
  const result = replaceCueText(before.document!, { query: 'ordinary', replacement: 'normal', target: 'all' });
  if (!('document' in result) || result.change?.kind !== 'replace_all') throw Error('fixture');
  observer.observe(before, { ...before, document: result.document }, null, 'edit', prepareBatchOperation(result.change));
  const exported = await log.collect();
  expect(JSON.stringify(exported)).not.toContain(marker);
  expect(exported.events[0].data.batch).toMatchObject({ query: 'ordinary', replacement: 'normal' });
  // Even a quoted assignment clipped by the parameter budget is recognized.
  const batch = prepareBatchOperation({ ...result.change, query: quoted, replacement: quoted })!;
  expect(JSON.stringify(batch)).not.toContain(marker);
});

it.each([
  { name: 'remove label', source: 'token=REVIEW_MARKER', query: 'token=', replacement: '', expected: 'REVIEW_MARKER' },
  { name: 'create label', source: 'label=REVIEW_MARKER', query: 'label', replacement: 'token', expected: 'token=REVIEW_MARKER' },
  { name: 'create label boundary', source: 'preXtoken=REVIEW_BOUNDARY', query: 'X', replacement: '-', expected: 'pre-token=REVIEW_BOUNDARY' },
  { name: 'remove label boundary', source: 'pre.token=REVIEW_BOUNDARY', query: '.', replacement: 'X', expected: 'preXtoken=REVIEW_BOUNDARY' },
  { name: 'create visible label boundary across ASS tag', source: 'preX{\\i1}to{\\i0}ken=REVIEW_BOUNDARY', query: 'X', replacement: '-', expected: 'pre-{\\i1}to{\\i0}ken=REVIEW_BOUNDARY' },
  { name: 'expose visible label at start across ASS tag', source: 'X{\\i1}to{\\i0}ken=REVIEW_BOUNDARY', query: 'X', replacement: '', expected: '{\\i1}to{\\i0}ken=REVIEW_BOUNDARY' },
  { name: 'ASS separator', source: 'Bearer\\hREVIEW_OLD', query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', expected: 'Bearer\\hREVIEW_NEW' },
  { name: 'ASS label', source: 'to{\\i1}ken=REVIEW_OLD', query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', expected: 'to{\\i1}ken=REVIEW_NEW' },
  { name: 'ASS output becomes sensitive', source: 'la{\\i1}bel=REVIEW_MARKER', query: 'label', replacement: 'token', expected: 'token{\\i1}=REVIEW_MARKER' },
])('protects both sample sides through actual history/export: $name', async ({ source, query, replacement, expected }) => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(2, source); const ordinary = query.includes('REVIEW_') ? 'ordinary unchanged' : `ordinary ${query}`;
  before.document!.cues[1].text = ordinary;
  const result = replaceCueText(before.document!, { query, replacement, target: 'all' });
  if (!('document' in result) || !result.change) throw Error('fixture');
  expect(result.document.cues[0].text).toBe(expected);
  const batch = prepareBatchOperation(result.change)!;
  let history = record(createHistory(before), { ...before, document: result.document }, null, batch);
  observer.observe(before, history.present, null, 'edit', history.past.at(-1)!.batch);
  for (const direction of ['undo', 'redo'] as const) {
    const previous = history.present, step = (direction === 'undo' ? history.past : history.future).at(-1)!;
    history = direction === 'undo' ? undo(history) : redo(history);
    observer.observe(previous, history.present, null, direction, step.batch);
  }
  expect(history.present.document!.cues[0].text).toBe(expected);
  const report = await log.collect();
  expect(report.events.map(e => e.data.batch?.direction)).toEqual(['apply', 'undo', 'redo']);
  expect(new Set(report.events.map(e => e.data.operationId)).size).toBe(1);
  expect(JSON.stringify(report)).not.toMatch(/REVIEW_(?:MARKER|OLD|NEW|BOUNDARY)/);
  for (const event of report.events) {
    expect(event.data.batch).toMatchObject({ query: '[redacted]', replacement: '[redacted]', samples: [
      { cueId: 'cue-0', beforeText: '[redacted]', afterText: '[redacted]' },
      ...(!query.includes('REVIEW_') ? [{ cueId: 'cue-1', beforeText: '[redacted]', afterText: '[redacted]' }] : []),
    ] });
    expect(byteSize(event)).toBeLessThanOrEqual(8192);
  }
});

it.each(['Bearer\\hREVIEW_OLD', 'to{\\i1}ken=REVIEW_OLD'])('protects parameters and all samples when the sensitive row is omitted: %s', source => {
  const before = state(20, 'ordinary REVIEW_OLD'); before.document!.cues[1].text = source;
  const result = replaceCueText(before.document!, { query: 'REVIEW_OLD', replacement: 'REVIEW_NEW', target: 'all' });
  if (!('document' in result) || result.change?.kind !== 'replace_all') throw Error('fixture');
  expect(result.document.cues[1].text).toBe(source.replace('REVIEW_OLD', 'REVIEW_NEW'));
  expect(result.document.cues[0].text).toBe('ordinary REVIEW_NEW');
  expect(result.change).toMatchObject({ query: '[redacted]', replacement: '[redacted]', replacementCount: 20 });
  expect(result.change.samples.map(s => s.cueId)).not.toContain('cue-1');
  expect(result.change.samples).toHaveLength(8);
  expect(JSON.stringify(result.change)).not.toMatch(/REVIEW_(?:OLD|NEW)/);
});

it.each([
  { source: 'token=REVIEW_VALUE note OLD', query: 'OLD', replacement: 'REVIEW_VALUE', ordinary: 'note OLD', count: 20 },
  { source: 'to{\\i1}ken="REVIEW_{\\i0}VALUE" note OLD', query: 'OLD', replacement: 'copied REVIEW_VALUE', ordinary: 'note OLD', count: 20 },
  { source: 'Bearer REVIEW_VALUE note OLD', query: 'OLD', replacement: 'copied review_value', ordinary: 'note OLD', count: 20 },
  { source: 'to{\\i1}ken=review_case', query: 'REVIEW_CASE', replacement: 'review_case', ordinary: 'note REVIEW_CASE', count: 19 },
  { source: 'note,token=REVIEW_VALUE', query: ',', replacement: ';', ordinary: 'note, punctuation', count: 20 },
])('withholds both sample sides and parameters when an omitted row exposes sensitive context: $source', ({ source, query, replacement, ordinary, count }) => {
  const before = state(20, ordinary).document!;
  before.cues[1].text = source;
  const result = replaceCueText(before, { query, replacement, target: 'all' });
  if (!('document' in result) || result.change?.kind !== 'replace_all') throw Error('fixture');
  expect(result.count).toBe(count);
  expect(result.document.cues[0].text).toBe(ordinary.replace(query, replacement));
  expect(result.document.cues[1].text).toBe(source.replace(query, replacement));
  if (count === 19) expect(result.document.cues[1]).toBe(before.cues[1]);
  expect(result.change).toMatchObject({ query: '[redacted]', replacement: '[redacted]', affectedCueCount: count, replacementCount: count, safetyTruncated: true });
  expect(result.change.samples).toHaveLength(8);
  expect(result.change.samples.map(sample => sample.cueId)).not.toContain('cue-1');
  expect(result.change.samples.every(sample => sample.beforeText === '[redacted]' && sample.afterText === '[redacted]')).toBe(true);
});

it.each([256, 512, 1024])('preserves dense non-sensitive matches and normal parameters: %i', repetitions => {
  const before = state(10, 'token=v zzzz '.repeat(repetitions));
  const result = replaceCueText(before.document!, { query: 'z', replacement: 'y', target: 'all' });
  if (!('document' in result) || result.change?.kind !== 'replace_all') throw Error('fixture');
  expect(result.count).toBe(10 * 4 * repetitions);
  expect(result.document.cues.every(cue => cue.text === 'token=v yyyy '.repeat(repetitions))).toBe(true);
  expect(result.change).toMatchObject({ query: 'z', replacement: 'y', affectedCueCount: 10 });
  expect(result.change.samples).toHaveLength(8);
  const safe = prepareBatchOperation(result.change)!.change;
  if (safe.kind !== 'replace_all') throw Error('fixture');
  expect(safe.query).toBe('z'); expect(safe.replacement).toBe('y');
  expect(safe.samples.every(s => s.beforeText === 'token=[redacted] zzzz '.repeat(repetitions).slice(0, 512)
    && s.afterText === 'token=[redacted] yyyy '.repeat(repetitions).slice(0, 512))).toBe(true);
});


it('protects ASS-obscured credentials in samples when the edited text is elsewhere', async () => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(1, 'Bearer\\hREVIEW_MARKER ordinary');
  const result = replaceCueText(before.document!, { query: 'ordinary', replacement: 'normal', target: 'all' });
  if (!('document' in result) || !result.change) throw Error('fixture');
  expect(result.change.safetyTruncated).toBe(true);
  observer.observe(before, { ...before, document: result.document }, null, 'edit', prepareBatchOperation(result.change));
  const report = await log.collect();
  expect(JSON.stringify(report)).not.toContain('REVIEW_MARKER');
  expect(report.events[0].truncated).toBe(true);
  expect(report.events[0].data.batch).toMatchObject({ query: 'ordinary', replacement: 'normal', safetyTruncated: true, samples: [
    { beforeText: '[redacted] ordinary', afterText: '[redacted] normal' },
  ] });
});

it.each([false, true])('protects bare copies outside the edited text through history travel (unsampled credential: %s)', async unsampled => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(unsampled ? 20 : 1, 'ordinary OLD');
  const marker = 'REVIEW_BARE_COPY';
  const credentialIndex = unsampled ? 1 : 0;
  before.document!.cues[credentialIndex].text = unsampled
    ? 'to{\\i1}ken="REVIEW_{\\i0}BARE_COPY" OLD' : `token=${marker} note OLD ${marker}`;
  if (unsampled) before.document!.cues[0].text = 'note OLD review_{\\i1}bare_copy';
  const result = replaceCueText(before.document!, { query: 'OLD', replacement: 'NEW', target: 'all' });
  if (!('document' in result) || result.change?.kind !== 'replace_all') throw Error('fixture');
  const batch = prepareBatchOperation(result.change)!;
  const after = { ...before, document: result.document };
  let history = record(createHistory(before), after, null, batch);
  const sampleIds = unsampled ? [0, 3, 5, 8, 11, 14, 16, 19].map(i => `cue-${i}`) : ['cue-0'];
  expect(batch.change.samples.map(sample => sample.cueId)).toEqual(sampleIds);
  expect(JSON.stringify(history.past.at(-1)!.batch)).not.toMatch(/review[_\\{]/i);
  observer.observe(before, history.present, null, 'edit', history.past.at(-1)!.batch);
  history = undo(history);
  expect(history.present).toBe(before);
  observer.observe(after, history.present, null, 'undo', history.future.at(-1)!.batch);
  history = redo(history);
  expect(history.present.document!.cues.map(cue => cue.text)).toEqual(before.document!.cues.map(cue => cue.text.replace('OLD', 'NEW')));
  observer.observe(before, history.present, null, 'redo', history.past.at(-1)!.batch);
  const report = await log.collect();
  expect(report.events.map(event => event.data.batch?.direction)).toEqual(['apply', 'undo', 'redo']);
  for (const event of report.events) {
    expect(event.data.operationId).toBe(batch.operationId);
    expect(event.data.batch).toMatchObject({ safetyTruncated: true, affectedCueCount: before.document!.cues.length, replacementCount: result.count });
    expect(JSON.stringify(event)).not.toMatch(/review[_\\{]/i);
  }
});

it('keeps QC fixes count-only across apply, undo and redo without changing subtitle text', async () => {
  const log = recorder(); await log.identify(1);
  const observer = new EditDiagnostics((action, outcome, data) => log.record('editor', action, outcome, data));
  const before = state(2, 'token=QC_SYNTHETIC_MARKER');
  const after = { ...before, document: { ...before.document!, cues: before.document!.cues.map(cue => ({ ...cue, text: '令牌=QC_SYNTHETIC_MARKER' })) } };
  const batch = prepareBatchOperation({ kind: 'qc_fix', affectedCueCount: 2, samples: [] })!;
  let history = record(createHistory(before), after, null, batch);
  observer.observe(before, history.present, null, 'edit', batch);
  history = undo(history); observer.observe(after, history.present, null, 'undo', history.future.at(-1)!.batch);
  history = redo(history); observer.observe(before, history.present, null, 'redo', history.past.at(-1)!.batch);
  expect(history.present.document!.cues.map(cue => cue.text)).toEqual(['令牌=QC_SYNTHETIC_MARKER', '令牌=QC_SYNTHETIC_MARKER']);
  const report = await log.collect();
  expect(JSON.stringify(report.events)).not.toContain('QC_SYNTHETIC_MARKER');
  expect(report.events.map(event => event.data.batch?.direction)).toEqual(['apply', 'undo', 'redo']);
  for (const event of report.events) expect(event.data).toEqual({ operationId: batch.operationId, batch: {
    kind: 'qc_fix', affectedCueCount: 2, samples: [], direction: event.data.batch!.direction, sampledCueCount: 0, omittedCueCount: 2,
  } });
});
