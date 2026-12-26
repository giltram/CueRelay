import { expect, it } from 'vitest';
import { defaultQcRules, type QcRules, type QcTerm } from '../contracts/qc-rules';
import type { AssDocument } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { checkSubtitles } from './check-subtitles';
import { cleanupKinds, defaultCleanupKinds, planQcFixes, qcFixCatalog, type CleanupKind } from './plan-fixes';
import { qcText } from './text-rules';
const rules = () => ({ ...structuredClone(defaultQcRules), enabled: Object.fromEntries(Object.keys(defaultQcRules.enabled).map(key => [key, true])) as QcRules['enabled'] });
const doc = (...texts: string[]): AssDocument => ({ schema_version: 2, source: 'original template', script: testScript, styles: [testStyle('Dialogue')], cues: texts.map((text, i) => ({ id: `new-${i}`, start_ms: i * 1000, end_ms: i * 1000 + 1000, style_id: 'Dialogue', text, source_id: `original-${i}`, ass_fields: { Layer: '2', Name: 'speaker', MarginL: '0', MarginR: '0', MarginV: '0' } })) });
function prepare(source: AssDocument, value = rules(), terms: QcTerm[] = []) {
  const issues = checkSubtitles(source, { rules: value, terms });
  const catalog = qcFixCatalog(source, issues, value);
  return { catalog, plan: (kinds: readonly CleanupKind[] = cleanupKinds) => planQcFixes(source, catalog, { kinds }, value), one: (id: string) => planQcFixes(source, catalog, { ids: [id] }, value) };
}
it.each([
  ['edge-space', '{\\i1} 甲 \\N 乙 {\\i0}', '{\\i1}甲\\N乙{\\i0}'],
  ['repeated-space', '甲 {\\i1}  乙\\N丙  丁', '甲 {\\i1}乙\\N丙 丁'],
  ['tab', '甲\t乙', '甲 乙'],
  ['special-space', '\u3000甲\u00a0', '甲'],
  ['invisible-character', '甲\u200b{\\i1}\u2060\ufeff乙', '甲{\\i1}乙'],
  ['redundant-break', '{\\i1}\\N\\n甲\\N{\\i0}\\N乙\r\n\n', '{\\i1}甲\\N{\\i0}乙'],
  ['mixed-punctuation', '你好,{\\i1}世界，再见！', '你好，{\\i1}世界，再见！'],
] as const)('fixes %s from the same single/bulk plans with source formatting intact', (kind, raw, expected) => {
  const source = doc(raw), original = structuredClone(source), value = prepare(source);
  const bulk = value.plan([kind]);
  expect(bulk.document.cues[0].text).toBe(expected);
  let single = source;
  // Each action fixes one precise occurrence; rechecking is explicit between actions.
  for (let i = 0; i < 20; i++) {
    const current = prepare(single), item = current.catalog.fixes.find(fix => fix.kind === kind);
    if (!item) break;
    single = current.one(item.id).document;
  }
  expect(single.cues[0].text).toBe(expected);
  expect(source).toEqual(original);
  expect({ ...bulk.document.cues[0], text: raw }).toEqual(source.cues[0]);
  expect(bulk.document.source).toBe(source.source);
  expect(bulk.document.styles).toBe(source.styles);
});
it('keeps special spaces independent and deduplicates overlapping space deletions', () => {
  const source = doc(' \u3000 甲  \u00a0  乙 ', '  '), value = prepare(source);
  expect(value.plan(defaultCleanupKinds).document.cues.map(cue => cue.text)).toEqual(['\u3000甲 \u00a0 乙', '']);
  expect(value.plan(['special-space']).document.cues[0].text).toBe('  甲 乙 ');
  expect(value.plan(cleanupKinds).document.cues.map(cue => cue.text)).toEqual(['甲 乙', '']);
  expect(value.plan().changes).toHaveLength(2);
  expect(value.catalog.fixes.filter(fix => fix.cueId === 'new-1' && fix.kind === 'special-space')).toHaveLength(0);
});
it('converts Tab first and combines only selected enabled space rules', () => {
  const source = doc('\t甲 \t 乙\t', '  elsewhere  '), value = rules();
  expect(prepare(source, value).plan(['tab']).document.cues[0].text).toBe(' 甲   乙 ');
  expect(prepare(source, value).plan(defaultCleanupKinds).document.cues[0].text).toBe('甲 乙');
  value.enabled['edge-space'] = false;
  expect(prepare(source, value).plan(defaultCleanupKinds).document.cues[0].text).toBe(' 甲 乙 ');
});
it('protects ASS hard spaces, emoji joiners, combining marks, variation selectors and all non-target Unicode', () => {
  const raw = '\\h  甲\\h\\h 👩‍💻 é فارسی‌ ☺️\u200b\u2060\ufeff';
  expect(prepare(doc(raw)).plan().document.cues[0].text).toBe('\\h 甲\\h\\h 👩‍💻 é فارسی‌ ☺️');
  expect(qcText('\r\n甲\r乙\n').text).toBe('\n甲\n乙\n');
});
it.each(['English, words; 12:30 3.14', '比例3:2，时间12:30', '网址https://example.com/a,中文，', 'hello! 中文！', '{\\pos(1,2)}正常，'])('preserves conservative punctuation exceptions in %s', raw => {
  expect(prepare(doc(raw)).plan(['mixed-punctuation']).changes).toEqual([]);
});
it('never enables a disabled rule and leaves default checks unchanged', () => {
  const source = doc(' 甲  乙\t\u200b\\N\\N'), value = prepare(source, defaultQcRules);
  expect(value.catalog.fixes).toHaveLength(0);
  expect(value.plan().document).toBe(source);
  expect(defaultCleanupKinds).toEqual(['edge-space', 'repeated-space', 'tab']);
});
it('uses full exact variant scope and preserves case, ASCII boundaries and tags without cascading', () => {
  const source = doc('艾{\\i1}倫 艾倫 埃伦 Alan ALAN Alan_1', '艾倫');
  const terms = [{ translation: '艾伦', non_recommended: ['艾倫', '埃伦', 'Alan'] }, { translation: '下一次', non_recommended: ['艾伦'] }];
  const value = prepare(source, rules(), terms), item = value.catalog.fixes.find(fix => fix.before === '艾倫')!;
  expect(item.after).toBe('艾伦');
  const same = value.catalog.fixes.filter(fix => fix.kind === 'terminology' && fix.before === item.before && fix.after === item.after);
  expect(same).toHaveLength(3);
  const plan = planQcFixes(source, value.catalog, { ids: same.map(fix => fix.id) }, rules());
  expect(plan.document.cues.map(cue => cue.text)).toEqual(['艾伦{\\i1} 艾伦 埃伦 Alan ALAN Alan_1', '艾伦']);
  expect(value.plan().document).toBe(source); // terminology never enters cleanup
});
it('withholds ambiguous and injected translations, including hard-space and newline matches', () => {
  const terms = [{ translation: '甲', non_recommended: ['bad'] }, { translation: '乙', non_recommended: ['bad'] },
    ...['{\\i1}', '\\N注入', '两\n行'].map(translation => ({ translation, non_recommended: ['unsafe'] })),
    { translation: 'x', non_recommended: ['甲\u00a0乙', '甲\n乙'] }];
  const source = doc('bad unsafe 甲\\h乙 甲\\N乙'), value = prepare(source, rules(), terms);
  expect(value.catalog.fixes).toEqual([]);
  expect(value.catalog.skipped).toBeGreaterThan(0);
  expect(checkSubtitles(source, { rules: rules(), terms }).find(issue => issue.type === 'terminology')!.evidence![0].ambiguous).toBe(true);
});
it('skips overlapping distinct term matches and unsafe syntax joins', () => {
  const source = doc('甲乙丙', '\\\u200bN'), value = prepare(source, rules(), [{ translation: 'A', non_recommended: ['甲乙'] }, { translation: 'B', non_recommended: ['乙丙'] }]);
  const plan = planQcFixes(source, value.catalog, { ids: value.catalog.fixes.map(fix => fix.id) }, rules());
  expect(plan.document).toBe(source);
  expect(plan.skipped).toBe(3);
});
it('plans all 150 hidden/unmounted rows once and returns the original for zero changes', () => {
  const source = doc(...Array.from({ length: 150 }, (_, i) => ` 行${i} `)), value = prepare(source);
  const preview = value.plan(['edge-space']);
  expect(preview.changes).toHaveLength(150);
  expect(value.plan(['edge-space'])).toEqual(preview);
  expect(value.plan([]).document).toBe(source);
  expect(prepare(preview.document).plan().document).toBe(preview.document);
});

it.each(['\\\u200bN', '\\\u2060h', '\\N\\\u200bn', '\\\ufeff{\\i1}N'])('keeps individual ASS syntax-join protection for %s', raw => {
  const value = prepare(doc(raw));
  for (const fix of value.catalog.fixes.filter(fix => fix.kind === 'invisible-character')) {
    const plan = value.one(fix.id);
    expect(qcText(plan.document.cues[0].text).text).toBe(qcText(raw).text.replace(/[\u200b\u2060\ufeff]/gu, ''));
  }
  if (raw === '\\\u200bN') expect(value.catalog.fixes).toHaveLength(0);
});

it('indexes dense hits without quadratic whole-row projections; bulk preview stays exact', () => {
  const value = rules(), measurements: { hits: number; catalogMs: number }[] = [];
  // Warm code paths before comparing supported row sizes (16384 UTF-16 units).
  prepare(doc('甲\u200b'.repeat(64)), value);
  for (const hits of [1024, 2048, 4096, 8192]) {
    const source = doc('甲\u200b'.repeat(hits)), issues = checkSubtitles(source, { rules: value });
    const started = performance.now(), catalog = qcFixCatalog(source, issues, value);
    measurements.push({ hits, catalogMs: performance.now() - started });
    expect(catalog.fixes).toHaveLength(hits);
    const preview = planQcFixes(source, catalog, { kinds: ['invisible-character'] }, value);
    expect(preview.document.cues[0].text).toBe('甲'.repeat(hits));
    expect(planQcFixes(source, catalog, { ids: catalog.fixes.map(fix => fix.id) }, value)).toEqual(preview);
  }
  console.log('dense QC catalog', JSON.stringify(measurements));
  expect(measurements[3].catalogMs).toBeLessThan(Math.max(250, measurements[0].catalogMs * 16));
});

it('rejects combined ASS syntax joins even when each individual deletion is safe', () => {
  const source = doc('\\\u200b\u2060N'), value = prepare(source);
  expect(value.catalog.fixes.filter(fix => fix.kind === 'invisible-character')).toHaveLength(2);
  const plan = value.plan(['invisible-character']);
  expect(plan.document).toBe(source); expect(plan.skipped).toBe(2);
});
