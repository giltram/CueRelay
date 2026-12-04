import { expect, it } from 'vitest';
import { defaultQcRules } from '../contracts/qc-rules';
import { checkTextRules, literalMatches, qcText } from './text-rules';
const rules = () => ({ ...structuredClone(defaultQcRules), enabled: Object.fromEntries(Object.keys(defaultQcRules.enabled).map(key => [key, true])) as typeof defaultQcRules.enabled });
it('preserves ASS source offsets, escapes and required Unicode sequences', () => {
  const raw = '{\\pos(1,2)} 甲\u200b乙\\NEnglish\\htext 👩‍💻 é فارسی‌';
  const findings = checkTextRules(raw, rules(), []);
  expect(findings.map(item => item.type)).toEqual(['edge-space', 'invisible-character']);
  expect(findings[1]).toMatchObject({ start: raw.indexOf('\u200b'), end: raw.indexOf('\u200b') + 1, evidence: '\u200b' });
  expect(qcText('a{\\i1}b').offsets).toEqual([0, 6, 7]);
  expect(checkTextRules('中文\\NEnglish\\htext', rules(), [])).toEqual([]);
});
it('separates space, tab and invisible toggles; preserves punctuation inside tags', () => {
  const value = rules();
  const raw = '\t甲  乙\u2060\ufeff\u00a0';
  expect(checkTextRules(raw, value, []).map(item => item.type)).toEqual(['edge-space', 'repeated-space', 'tab', 'invisible-character', 'invisible-character']);
  value.enabled.tab = false;
  expect(checkTextRules(raw, value, []).some(item => item.type === 'tab')).toBe(false);
  expect(checkTextRules('{\\pos(1,2)}“你好”\\NHello, world!', value, [])).toEqual([]);
});
it.each(['“你好” (Hello) 【说明】', '「甲\\N乙」', "It's Alan’s book", 'English, words; 12:30 3.14', '6.5" screen (2026)', '"2026"', '参考 (https://example.org/a(b?q=[1)', '地址：https://example.com/a?q=1,中文，'])('does not infer punctuation defects in %s', text => {
  expect(checkTextRules(text, rules(), [])).toEqual([]);
});
it('pairs within a cue and flags explicit mixed punctuation conservatively', () => {
  expect(checkTextRules('“你好', rules(), [])).toMatchObject([{ type: 'unpaired-punctuation', evidence: '“' }]);
  expect(checkTextRules('([)]', rules(), []).filter(item => item.type === 'unpaired-punctuation')).toHaveLength(2);
  expect(checkTextRules('你好,世界，再见！', rules(), [])).toMatchObject([{ type: 'mixed-punctuation', evidence: ',', recommendation: '，' }]);
  expect(checkTextRules('你好,世界', rules(), [])).toEqual([]);
});
it('checks only configured pairs, including custom and symmetric pairs', () => {
  const value = rules();
  expect(value.punctuationPairs).toEqual(['()', '[]', '（）', '【】', '「」', '『』', '“”', '""']);
  value.punctuationPairs = ['〈〉', '""'];
  expect(checkTextRules('（[“〈未闭合', value, [])).toMatchObject([{ type: 'unpaired-punctuation', evidence: '〈' }]);
  expect(checkTextRules('〈甲\\N乙〉 "2026" 6.5"', value, [])).toEqual([]);
  expect(checkTextRules('〉', value, [])).toMatchObject([{ evidence: '〉' }]);
  expect(checkTextRules('"未闭合', value, [])).toMatchObject([{ evidence: '"' }]);
  value.punctuationPairs = [];
  expect(checkTextRules('（[“〈"未闭合', value, [])).toEqual([]);
});
it('retains UTF-16 source evidence for configured symbols outside the BMP', () => {
  const value = rules(); value.punctuationPairs = ['🙶🙷'];
  expect(checkTextRules('{\\i1}🙶甲', value, [])).toMatchObject([{ start: 5, end: 7, evidence: '🙶' }]);
  expect(checkTextRules('🙶甲🙷', value, [])).toEqual([]);
});
it('uses case sensitive literal terms with ASCII word boundaries, never translation inference', () => {
  expect(literalMatches('TODO TODOish todo TODO_1 (TODO)', 'TODO')).toEqual([0, 26]);
  expect(literalMatches('大艾倫和艾倫', '艾倫')).toEqual([1, 4]);
  const terms = [{ translation: '艾伦', non_recommended: ['艾倫', '埃伦'] }];
  const findings = checkTextRules('艾倫 TODO 待确认', rules(), terms);
  expect(findings).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'terminology', recommendation: '艾伦' }), expect.objectContaining({ type: 'leftover', evidence: 'TODO' })]));
  expect(checkTextRules('Alan 艾伦', rules(), terms)).toEqual([]);
});
it('keeps all new checks off at compatibility defaults', () => {
  expect(checkTextRules(' TODO  艾倫\t\u200b“', defaultQcRules, [{ translation: '艾伦', non_recommended: ['艾倫'] }])).toEqual([]);
});
it('protects hard spaces without inventing visible characters in literal text', () => {
  const value = rules(); value.leftoverKeywords = ['甲\u00a0乙', '\uE000'];
  expect(qcText('甲\\h乙').text).toBe('甲\u00a0乙');
  expect(checkTextRules('甲\\h乙', value, [])).toMatchObject([{ type: 'leftover', evidence: '甲\\h乙' }]);
  expect(checkTextRules('\\h\\h', value, [])).toEqual([]);
});
