import { describe, expect, it } from 'vitest';
import type { AssDocument } from '../contracts/subtitles';
import { testScript, testStyle } from '../contracts/subtitles.test-fixtures';
import { resolveTxtSpeaker, SpeakerSelectionError } from './txt-speakers';
import { createTxtFilling, prepareTxtFill, txtRemainingFragments, retargetTxtFilling, txtTargetDecision } from './txt-filling';
import { isTxtFillingDraft } from '../workspace-drafts/txt-filling-validation';
import { newestSpeakerRules } from '../contracts/speaker-rules';

const rules = [{ aliases: ['b', 'bbh', 'badboyhalo'], style_name: 'BBH' }, { aliases: ['s', 'skeppy'], style_name: 'Skeppy' }];
const document = (): AssDocument => ({ schema_version: 2, source: '', script: testScript,
  styles: [{ ...testStyle('Default'), id: 'default' }, { ...testStyle('BBH'), id: 'bbh' }, { ...testStyle('Skeppy'), id: 'skeppy' }],
  cues: ['a', 'b', 'c'].map((id, index) => ({ id, text: '', style_id: 'skeppy', start_ms: index * 1000, end_ms: index * 1000 + 1000 })) });
let sequence = 0;
const id = () => `part-${++sequence}`;
const resolve = (source: string, start = 0, end = source.length) => resolveTxtSpeaker(source, start, end, rules, document());
const failure = (source: string, reason: SpeakerSelectionError['reason']) => {
  try { resolve(source); throw new Error('Expected failure'); }
  catch (error) { expect(error).toBeInstanceOf(SpeakerSelectionError); expect((error as SpeakerSelectionError).reason).toBe(reason); }
};

describe('TXT speaker source projection', () => {
  it.each(['b: 台词', ' B ： 台词', '\tBBH:\t台词', 'badboyhalo：台词'])('normalizes prefix %s while preserving source', source => {
    const result = resolve(source);
    expect(result.text).toBe('台词'); expect(result.styleId).toBe('bbh');
  });
  it('inherits the full source line role for a body-only or split selection', () => {
    const source = 'b: 第一段。第二段';
    expect(resolve(source, 3, 6)).toMatchObject({ text: '第一段', styleId: 'bbh', removedPrefixes: [] });
    expect(resolve(source, 7)).toMatchObject({ text: '第二段', styleId: 'bbh' });
    expect(resolve('  b: 台词', 2)).toMatchObject({ text: '台词', styleId: 'bbh' });
  });
  it('uses Default for each unprefixed line and keeps visible parenthetical text', () => {
    expect(resolve('（旁白：这里是说明）')).toMatchObject({ text: '（旁白：这里是说明）', styleId: 'default' });
    expect(resolve('b: 台词\n无前缀', 6)).toMatchObject({ text: '无前缀', styleId: 'default' });
    expect(resolve('b 没有冒号')).toMatchObject({ text: 'b 没有冒号', styleId: 'default' });
  });
  it.each(['\n', '\r\n', '\r'])('allows same speaker across %j and removes each prefix', newline => {
    expect(resolve(`b: 第一行${newline}BBH：第二行`)).toMatchObject({ text: '第一行\\N第二行', styleId: 'bbh' });
  });
  it('rejects different speakers even if they share a style, and prefixed/default mixing', () => {
    failure('b: 第一行\ns: 第二行', 'mixedSpeakers'); failure('b: 第一行\n（旁白）', 'mixedSpeakers');
    const shared = rules.map(rule => ({ ...rule, style_name: 'BBH' }));
    expect(() => resolveTxtSpeaker('b: 一\ns: 二', 0, 9, shared, document())).toThrow(SpeakerSelectionError);
  });
  it('reports unknown prefixes and missing styles instead of silently falling back', () => {
    failure('a: 第三人', 'unknownPrefix');
    const doc = document(); doc.styles = doc.styles.filter(style => style.id !== 'bbh');
    expect(() => resolveTxtSpeaker('b: 一', 0, 4, rules, doc)).toThrow('missingStyle');
    doc.styles = doc.styles.filter(style => style.id !== 'default');
    expect(() => resolveTxtSpeaker('旁白', 0, 2, rules, doc)).toThrow('missingStyle');
  });
  it('rejects a partial prefix and selection containing only a prefix', () => {
    expect(() => resolve('bbh: 台词', 1)).toThrow('partialPrefix');
    const doc = document(), draft = createTxtFilling(doc, 'a', 'b: 台词', id);
    expect(() => prepareTxtFill(doc, draft, 0, 3, id, rules)).toThrow();
  });
});

describe('speaker fill atomicity and recovery', () => {
  it('stores the transformed body/style with source proof, restores and replaces safely', () => {
    const doc = document(), draft = createTxtFilling(doc, 'a', 'b: 第一行\r\nBBH：第二行', id);
    const filled = prepareTxtFill(doc, draft, 0, draft.originalText.length, id, rules);
    expect(filled.document.cues[0]).toMatchObject({ text: '第一行\\N第二行', style_id: 'bbh' });
    expect(filled.document.cues.slice(1)).toEqual(doc.cues.slice(1));
    expect(filled.draft.fragments.map(part => part.text).join('')).toBe(draft.originalText);
    expect(isTxtFillingDraft(JSON.parse(JSON.stringify(filled.draft)))).toBe(true);
    const back = retargetTxtFilling(filled.document, filled.draft, 'a');
    expect(txtTargetDecision(back, filled.document)).toMatchObject({ kind: 'replace' });
    // Reapplying the identical allocation does not retroactively apply changed rules.
    const again = prepareTxtFill(filled.document, back, 0, draft.originalText.length, id, []);
    expect(again.changed).toBe(false); expect(again.document).toBe(filled.document);
    const changed = prepareTxtFill(filled.document, back, 3, 6, id, rules);
    expect(changed.document.cues[0]).toMatchObject({ text: '第一行', style_id: 'bbh' });
    expect(isTxtFillingDraft(changed.draft)).toBe(true);
    expect(draft.targetIndex).toBe(0); expect(doc.cues[0].text).toBe('');
  });
  it('rejects malformed recovery ranges or mismatched transformed text', () => {
    const doc = document(), draft = createTxtFilling(doc, 'a', 'b: 台词', id);
    const result = prepareTxtFill(doc, draft, 0, 5, id, rules);
    for (const ranges of [[{ start: -1, end: 3 }], [{ start: 0, end: 4 }], [{ start: 1, end: 3 }], [{ start: 0, end: 3 }, { start: 0, end: 3 }]]) {
      const bad = structuredClone(result.draft); bad.fragments[0].assignment!.removedPrefixes = ranges;
      expect(isTxtFillingDraft(bad)).toBe(false);
    }
    const bad = structuredClone(result.draft); bad.fragments[0].assignment!.text = '不同文字';
    expect(isTxtFillingDraft(bad)).toBe(false);
  });
  it('does not count leftover prefixes as unfilled body', () => {
    const doc = document(), draft = createTxtFilling(doc, 'a', 'b: 台词\ns: 下一句', id);
    const first = prepareTxtFill(doc, draft, 3, 5, id, rules);
    const last = prepareTxtFill(first.document, first.draft, 9, 12, id, rules);
    expect(txtRemainingFragments(last.draft, true)).toBe(0);
    expect(txtRemainingFragments(last.draft, false)).toBeGreaterThan(0);
    expect(last.draft.reading).toBeNull();
    expect(isTxtFillingDraft(last.draft)).toBe(true);
  });
  it('only accepts newer configuration snapshots', () => {
    const current = { version: 3, rules };
    expect(newestSpeakerRules(current, { version: 2, rules: [] })).toBe(current);
    expect(newestSpeakerRules(current, undefined)).toBe(current);
    expect(newestSpeakerRules(current, { version: 4, rules: [] })?.rules).toEqual([]);
  });
});
