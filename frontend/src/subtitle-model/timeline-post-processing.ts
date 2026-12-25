import type { AssDocument, Cue } from '../contracts/subtitles';
import { orderCues } from './cue-order';
import { MAX_TIME_MS, validateInterval } from './timing';

export const defaultPostProcessing = {
  overlap: false, overlapMs: 50,
  extend: false, leadMs: 100, trailMs: 200,
  gaps: true, gapMs: 100,
  snap: false, startEarlierMs: 80, startLaterMs: 80, endEarlierMs: 120, endLaterMs: 120,
};
export type PostProcessingOptions = typeof defaultPostProcessing;
export type Rule = 'overlap' | 'extend' | 'gaps' | 'snap';
export interface RuleStats { rows: number; gaps: number; endpoints: number; skipped: number }
export interface TimingChange { row: number; before: Cue; after: Cue; reasons: Rule[] }
export interface PostProcessingPreview {
  document: AssDocument;
  changes: TimingChange[];
  stats: Record<Rule, RuleStats>;
}
export interface PostProcessingContext {
  minimumDurationMs?: number;
  durationMs?: number | null;
  /** Sorted local encoding keyframe index, in milliseconds, independent of viewport. */
  keyframes?: Float64Array;
}
export const postProcessingFields = {
  overlap: ['overlapMs'], extend: ['leadMs', 'trailMs'], gaps: ['gapMs'],
  snap: ['startEarlierMs', 'startLaterMs', 'endEarlierMs', 'endLaterMs'],
} as const;
const rules: Rule[] = ['overlap', 'extend', 'gaps', 'snap'];
const floorGrid = (n: number) => Math.floor(n / 10) * 10;

/** Pure preview from the applied snapshot. Never mutates ASS event order or metadata. */
export function postProcessTimes(document: AssDocument, targets: 'all' | ReadonlySet<string>,
  options: PostProcessingOptions, context: PostProcessingContext = {}): PostProcessingPreview {
  for (const rule of rules) if (options[rule]) for (const key of postProcessingFields[rule]) {
    const value = options[key];
    if (!Number.isSafeInteger(value) || value < 0 || value % 10) throw new Error(`Invalid milliseconds: ${key}`);
  }
  const stats = Object.fromEntries(rules.map(rule => [rule, { rows: 0, gaps: 0, endpoints: 0, skipped: 0 }])) as Record<Rule, RuleStats>;
  const affected = new Map(rules.map(rule => [rule, new Set<string>()]));
  const reasons = new Map<string, Set<Rule>>();
  const ordered = orderCues(document.cues);
  const groups = new Map<string, Cue[]>();
  for (const cue of ordered) {
    validateInterval(cue.start_ms, cue.end_ms);
    const group = groups.get(cue.style_id) ?? [];
    group.push(cue); groups.set(cue.style_id, group);
  }
  const next = new Map(document.cues.map(cue => [cue.id, cue]));
  const minimum = context.minimumDurationMs ?? 500;
  const limit = Math.min(MAX_TIME_MS, context.durationMs == null ? MAX_TIME_MS : floorGrid(context.durationMs));
  const selected = (cue: Cue) => targets === 'all' || targets.has(cue.id);
  const get = (cue: Cue) => next.get(cue.id)!;
  const record = (rule: Rule, cue: Cue, start: number, end: number) => {
    const old = get(cue);
    const endpoints = Number(old.start_ms !== start) + Number(old.end_ms !== end);
    if (!endpoints) return false;
    next.set(cue.id, { ...old, start_ms: start, end_ms: end });
    affected.get(rule)!.add(cue.id); stats[rule].endpoints += endpoints;
    const set = reasons.get(cue.id) ?? new Set<Rule>(); set.add(rule); reasons.set(cue.id, set);
    return true;
  };
  for (const group of groups.values()) {
    // Sweep connected overlap components. Only an isolated ordinary crossing pair is repairable.
    const frozen = new Set<string>();
    for (let i = 0; i < group.length;) {
      let j = i + 1, end = group[i].end_ms;
      while (j < group.length && group[j].start_ms < end) { end = Math.max(end, group[j].end_ms); j++; }
      const a = group[i], b = group[i + 1];
      const simple = j - i === 2 && a.start_ms < b.start_ms && a.end_ms < b.end_ms;
      if (j - i > 1 && !simple) for (let k = i; k < j; k++) frozen.add(group[k].id);
      i = j;
    }
    const movable = (cue: Cue) => selected(cue) && cue.start_ms < cue.end_ms && cue.end_ms <= limit && !frozen.has(cue.id);
    for (const rule of rules) if (options[rule]) {
      for (const cue of group) if (selected(cue) && !movable(cue)) stats[rule].skipped++;
    }
    if (options.overlap) for (let i = 0; i + 1 < group.length; i++) {
      const a = get(group[i]), b = get(group[i + 1]), overlap = a.end_ms - b.start_ms;
      if ((!selected(a) && !selected(b)) || overlap <= 0 || overlap > options.overlapMs) continue;
      if (!movable(a) || !movable(b) || a.start_ms >= b.start_ms || a.end_ms >= b.end_ms || b.start_ms - a.start_ms < minimum) {
        stats.overlap.skipped++; continue;
      }
      if (record('overlap', a, a.start_ms, b.start_ms)) stats.overlap.gaps++;
    }
    if (options.extend) {
      // Allocate each existing free gap once. Unselected and frozen endpoints request zero.
      let occupiedEnd = 0;
      for (let i = 0; i <= group.length; i++) {
        const a = i > 0 ? get(group[i - 1]) : undefined, b = i < group.length ? get(group[i]) : undefined;
        const left = Math.max(a?.end_ms ?? 0, occupiedEnd), right = b?.start_ms ?? limit;
        occupiedEnd = left;
        const available = Math.max(0, Math.min(right, limit) - left);
        const out = a && movable(a) ? options.trailMs : 0;
        const lead = b && movable(b) ? options.leadMs : 0;
        if (!out && !lead) continue;
        if (available <= 0) { stats.extend.skipped++; continue; }
        let x = out, y = lead;
        if (x + y > available) {
          x = floorGrid(available * out / (out + lead));
          y = Math.min(lead, floorGrid(available) - x);
        }
        let changed = false;
        if (a) changed = record('extend', a, a.start_ms, a.end_ms + x) || changed;
        if (b) changed = record('extend', b, b.start_ms - y, b.end_ms) || changed;
        if (changed && a && b) stats.extend.gaps++;
      }
    }
    if (options.gaps) for (let i = 0; i + 1 < group.length; i++) {
      const a = get(group[i]), b = get(group[i + 1]), gap = b.start_ms - a.end_ms;
      if ((!selected(a) && !selected(b)) || gap <= 0 || gap >= options.gapMs) continue;
      if (!movable(a) || !movable(b) || b.start_ms > limit) { stats.gaps.skipped++; continue; }
      if (record('gaps', a, a.start_ms, b.start_ms)) stats.gaps.gaps++;
    }
    if (options.snap) {
      const frames = context.keyframes;
      // Binary nearest lookup, equal distance resolves to the earlier keyframe.
      const nearest = (time: number, earlier: number, later: number) => {
        if (!frames?.length) return undefined;
        let lo = 0, hi = frames.length;
        while (lo < hi) { const m = (lo + hi) >>> 1; if (frames[m] < time) lo = m + 1; else hi = m; }
        let best: number | undefined;
        for (const k of [lo - 1, lo]) {
          const f = frames[k];
          if (f === undefined || f < time - earlier || f > time + later) continue;
          if (best === undefined || Math.abs(f - time) < Math.abs(best - time)) best = f;
        }
        if (best === undefined) return undefined;
        const rounded = Math.round(best / 10) * 10;
        return rounded >= time - earlier && rounded <= time + later ? rounded : undefined;
      };
      let occupiedEnd = 0;
      for (let i = 0; i < group.length; i++) {
        if (i) occupiedEnd = Math.max(occupiedEnd, get(group[i - 1]).end_ms);
        for (const endpoint of ['start', 'end'] as const) {
          const cue = get(group[i]);
          if (!movable(cue)) continue;
          const previous = i ? get(group[i - 1]) : undefined;
          const following = i + 1 < group.length ? get(group[i + 1]) : undefined;
          if (endpoint === 'start' && previous?.end_ms === cue.start_ms) {
            if (!movable(previous)) stats.snap.skipped++;
            continue; // shared boundary owned by preceding end
          }
          const shared = endpoint === 'end' && following?.start_ms === cue.end_ms;
          if (shared && !movable(following!)) { stats.snap.skipped++; continue; }
          const time = endpoint === 'start' ? cue.start_ms : cue.end_ms;
          const earlier = endpoint === 'start' ? options.startEarlierMs : shared ? Math.min(options.endEarlierMs, options.startEarlierMs) : options.endEarlierMs;
          const later = endpoint === 'start' ? options.startLaterMs : shared ? Math.min(options.endLaterMs, options.startLaterMs) : options.endLaterMs;
          const target = nearest(time, earlier, later);
          if (target === undefined || target === time) continue;
          const start = endpoint === 'start' ? target : cue.start_ms, end = endpoint === 'end' ? target : cue.end_ms;
          const validDuration = (s: number, e: number, old: Cue) => e > s && (e - s >= old.end_ms - old.start_ms || e - s >= minimum);
          if (start < 0 || end > limit || !validDuration(start, end, cue)
            || start < occupiedEnd
            || (endpoint === 'start' && previous && occupiedEnd === cue.start_ms && previous.end_ms !== cue.start_ms)
            || (following && (shared ? !validDuration(target, following.end_ms, following) : end > following.start_ms))) {
            stats.snap.skipped++; continue;
          }
          record('snap', cue, start, end);
          if (shared) { record('snap', following!, target, following!.end_ms); stats.snap.gaps++; }
        }
      }
    }
  }
  const changes: TimingChange[] = [];
  ordered.forEach((cue, index) => {
    const after = get(cue);
    validateInterval(after.start_ms, after.end_ms);
    if (cue.start_ms !== after.start_ms || cue.end_ms !== after.end_ms) changes.push({ row: index + 1, before: cue, after, reasons: [...reasons.get(cue.id)!] });
    else next.set(cue.id, cue);
  });
  // Validate the complete result with a prefix maximum: no newly intersecting nonadjacent rows.
  for (const group of groups.values()) {
    let originalEnd = -1, resultEnd = -1;
    for (const cue of group) {
      const after = get(cue);
      if (after.start_ms < resultEnd && cue.start_ms >= originalEnd) throw new Error('Unsafe overlap');
      originalEnd = Math.max(originalEnd, cue.end_ms); resultEnd = Math.max(resultEnd, after.end_ms);
    }
  }
  for (const rule of rules) stats[rule].rows = affected.get(rule)!.size;
  return { document: changes.length ? { ...document, cues: document.cues.map(get) } : document, changes, stats };
}
