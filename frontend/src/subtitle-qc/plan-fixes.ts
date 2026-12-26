import type { QcRules } from '../contracts/qc-rules';
import type { AssDocument } from '../contracts/subtitles';
import type { QcIssue } from './check-subtitles';
import { qcText } from './text-rules';

export const cleanupKinds = ['edge-space', 'repeated-space', 'tab', 'special-space', 'invisible-character', 'redundant-break', 'mixed-punctuation'] as const;
export type CleanupKind = typeof cleanupKinds[number];
export type FixKind = CleanupKind | 'terminology';
export const defaultCleanupKinds: readonly CleanupKind[] = ['edge-space', 'repeated-space', 'tab'];
interface Edit { start: number; end: number; value: string }
export interface QcFix {
  id: string;
  cueId: string;
  issueId: string;
  kind: FixKind;
  /** Original visible UTF-16 span. Never a raw-source deletion range. */
  start: number;
  end: number;
  before: string;
  after: string;
  edits: readonly Edit[];
}
export interface FixCatalog { fixes: QcFix[]; skipped: number }
export interface FixPlan {
  document: AssDocument;
  changes: { cueId: string; before: string; after: string }[];
  skipped: number;
}
const ordinary = (text: string) => [...text.matchAll(/ +/g)];
const unsafeTerm = /[{}\\\r\n\u0000-\u001f\u007f]/u;

/** Derive actions exclusively from the enabled rules' evidence in a complete report. */
export function qcFixCatalog(document: AssDocument, issues: readonly QcIssue[], rules: QcRules): FixCatalog {
  const fixes: QcFix[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const rows = new Map(document.cues.map(cue => [cue.id, cue]));
  const projections = new Map<string, { projection: ReturnType<typeof qcText>; starts: Map<number, number>; ends: Map<number, number> }>();
  for (const issue of issues) {
    if (!rules.enabled[issue.type as keyof QcRules['enabled']] || issue.cueIds.length !== 1) continue;
    const cueId = issue.cueIds[0], cue = rows.get(cueId);
    if (!cue) continue;
    let indexed = projections.get(cueId);
    if (!indexed) {
      const projection = qcText(cue.text);
      indexed = { projection, starts: new Map(projection.offsets.map((offset, i) => [offset, i])), ends: new Map(projection.ends.map((offset, i) => [offset, i])) };
      projections.set(cueId, indexed);
    }
    const { projection, starts, ends } = indexed;
    const { text, hardSpaces } = projection;
    for (const [index, finding] of (issue.evidence ?? []).entries()) {
      const start = starts.get(finding.start) ?? -1, last = ends.get(finding.end) ?? -1, end = last + 1;
      if (start < 0 || last < start || cue.text.slice(finding.start, finding.end) !== finding.evidence) { skipped++; continue; }
      const before = text.slice(start, end);
      const add = (kind: FixKind, edits: Edit[]) => {
        edits = edits.filter(edit => text.slice(edit.start, edit.end) !== edit.value);
        const key = JSON.stringify([cueId, kind, start, end]);
        if (!edits.length || seen.has(key)) return;
        seen.add(key);
        const after = applyVisible(before, edits.map(edit => ({ ...edit, start: edit.start - start, end: edit.end - start })));
        // Edits cannot insert braces/backslashes. Only their boundary neighbours can
        // form new ASS escapes; include preserved blocks between visible units too.
        // Avoid rebuilding/reprojecting the whole row for every individual hit.
        const left = Math.max(0, edits[0].start - 1), right = Math.min(text.length, edits.at(-1)!.end + 1);
        const rawStart = projection.offsets[left], rawEnd = projection.ends[right - 1];
        const expected = applyVisible(text.slice(left, right), edits.map(edit => ({ ...edit, start: edit.start - left, end: edit.end - left })));
        if (qcText(applySource(cue.text, projection, edits, rawStart, rawEnd)).text !== expected) { skipped++; return; }
        fixes.push({ id: `${issue.id}:${index}:${kind}`, cueId, issueId: issue.id, kind, start, end, before, after, edits });
      };
      const remove = (from: number, to: number): Edit[] => Array.from({ length: to - from }, (_, i) => ({ start: from + i, end: from + i + 1, value: '' }));
      switch (finding.type) {
        case 'edge-space':
          add('edge-space', [...before.matchAll(/ /g)].flatMap(match => remove(start + match.index, start + match.index + 1)));
          add('special-space', [...before.matchAll(/[\u00a0\u3000]/g)].flatMap(match => remove(start + match.index, start + match.index + 1)));
          break;
        case 'repeated-space':
          add('repeated-space', ordinary(before).flatMap(match => remove(start + match.index + 1, start + match.index + match[0].length)));
          if (/[\u00a0\u3000]/.test(before)) add('special-space', [{ start, end: start + 1, value: ' ' }, ...remove(start + 1, end)]);
          break;
        case 'tab': if (before === '\t') add('tab', [{ start, end, value: ' ' }]); break;
        case 'invisible-character': if (/^[\u200b\u2060\ufeff]+$/.test(before)) add('invisible-character', remove(start, end)); break;
        case 'redundant-break': if (/^\n+$/.test(before)) add('redundant-break', remove(start, end)); break;
        case 'mixed-punctuation':
          if (before.length === 1 && ({ ',': '，', ';': '；', ':': '：', '!': '！', '?': '？' } as Record<string, string>)[before] === finding.recommendation)
            add('mixed-punctuation', [{ start, end, value: finding.recommendation! }]);
          break;
        case 'terminology':
          if (!finding.recommendation || finding.ambiguous || unsafeTerm.test(before) || unsafeTerm.test(finding.recommendation)
            || hardSpaces.some(at => at >= start && at < end)) { skipped++; break; }
          add('terminology', [{ start, end, value: finding.recommendation }]);
          break;
      }
    }
  }
  return { fixes, skipped };
}

function applyVisible(text: string, edits: readonly Edit[]) {
  let end = 0;
  const parts: string[] = [];
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    parts.push(text.slice(end, edit.start), edit.value); end = edit.end;
  }
  return parts.join('') + text.slice(end);
}

function applySource(source: string, { offsets, ends }: ReturnType<typeof qcText>, edits: readonly Edit[], rawStart = 0, rawLimit = source.length) {
  let rawEnd = rawStart; const parts: string[] = [];
  for (const edit of edits) {
    parts.push(source.slice(rawEnd, offsets[edit.start]), edit.value);
    // Remove visible units separately, preserving ASS blocks between them.
    rawEnd = ends[edit.start];
    for (let at = edit.start + 1; at < edit.end; at++) {
      parts.push(source.slice(rawEnd, offsets[at])); rawEnd = ends[at];
    }
  }
  return parts.join('') + source.slice(rawEnd, rawLimit);
}

/** Preview and application use this same immutable result; no rematching of output. */
export function planQcFixes(document: AssDocument, catalog: FixCatalog, selection: { ids?: readonly string[]; kinds?: readonly CleanupKind[] }, rules: QcRules): FixPlan {
  const ids = new Set(selection.ids), kinds = new Set<FixKind>(selection.kinds);
  const chosen = catalog.fixes.filter(fix => ids.has(fix.id) || kinds.has(fix.kind));
  if (!chosen.length) return { document, changes: [], skipped: catalog.skipped };
  const byCue = new Map<string, QcFix[]>();
  for (const fix of chosen) {
    if (!byCue.has(fix.cueId)) byCue.set(fix.cueId, []);
    byCue.get(fix.cueId)!.push(fix);
  }
  const changes: FixPlan['changes'] = [];
  let skipped = catalog.skipped;
  const cues = document.cues.map(cue => {
    const fixes = byCue.get(cue.id);
    if (!fixes?.length) return cue;
    const projection = qcText(cue.text), { text, hardSpaces } = projection;
    // All overlaps involving a term/punctuation replacement are conservative skips.
    // Cleanup-only deletions form a union, so a space hit by two rules is removed once.
    const conflicted = new Set<QcFix>();
    for (const a of fixes.filter(fix => fix.kind === 'terminology' || fix.kind === 'mixed-punctuation')) {
      for (const b of fixes) if (a !== b && a.edits.some(x => b.edits.some(y => x.start < y.end && y.start < x.end))) {
        conflicted.add(a); conflicted.add(b);
      }
    }
    skipped += conflicted.size;
    const safe = fixes.filter(fix => !conflicted.has(fix));
    const replacements = new Map<number, string>(), removed = new Set<number>();
    for (const fix of safe) for (const edit of fix.edits) {
      replacements.set(edit.start, edit.value);
      for (let at = edit.start + 1; at < edit.end; at++) removed.add(at);
      if (!edit.value) removed.add(edit.start);
    }
    // Only selected, enabled ordinary-space rules can clean spaces created by Tab.
    const tabs = safe.filter(fix => fix.kind === 'tab');
    for (const tab of tabs) {
      let left = tab.start, right = tab.end;
      const plain = (at: number) => !hardSpaces.includes(at) && (text[at] === ' ' || replacements.get(at) === ' ');
      while (left > 0 && plain(left - 1)) left--;
      while (right < text.length && plain(right)) right++;
      const selected = (kind: CleanupKind) => kinds.has(kind) && rules.enabled[kind as keyof QcRules['enabled']];
      if (selected('edge-space') && (left === 0 || text[left - 1] === '\n' || right === text.length || text[right] === '\n')) {
        for (let at = left; at < right; at++) removed.add(at);
      } else if (selected('repeated-space')) for (let at = left + 1; at < right; at++) removed.add(at);
    }
    // A single source slot owns each output character, preserving all intervening ASS blocks.
    const edits: Edit[] = [];
    for (let at = 0; at < text.length; at++) {
      const value = removed.has(at) ? '' : replacements.get(at);
      if (value !== undefined && value !== text[at]) edits.push({ start: at, end: at + 1, value });
    }
    if (!edits.length) return cue;
    const expected = applyVisible(text, edits);
    const after = applySource(cue.text, projection, edits);
    // Do not create new ASS syntax by joining formerly separated literal characters.
    if (qcText(after).text !== expected) { skipped += safe.length; return cue; }
    if (after === cue.text) return cue;
    changes.push({ cueId: cue.id, before: cue.text, after });
    return { ...cue, text: after };
  });
  return { document: changes.length ? { ...document, cues } : document, changes, skipped };
}
