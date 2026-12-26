import { redactSensitiveText } from '../contracts/sensitive-text';
import { BATCH_SAMPLE_TEXT_LIMIT, type BatchChange, type TextSample, type TimingSample } from '../contracts/batch-edit';
import type { BatchEvent } from './schema';
import type { AccountStatus, Context, CueFields, EventData, SafeError, TimeDraft } from './schema';

/** No free-form error messages: libraries/servers can echo passwords, filenames or bodies. */
export function safeError(value: unknown): SafeError {
  let type = 'Error', stack: string[] = [];
  try {
    if (value instanceof Error) {
      if (['Error', 'TypeError', 'RangeError', 'SyntaxError', 'AbortError', 'NotAllowedError', 'QuotaExceededError', 'DataCloneError', 'AudioExtractionError', 'ApiError', 'ResponseUnknownError', 'InvalidStateError', 'NotSupportedError', 'SecurityError', 'NotReadableError', 'OperationError', 'TimeoutError'].includes(value.name)) type = value.name;
      // Retain source positions only; never the first line, function arguments, URL query or absolute path.
      stack = (value.stack || '').split('\n').slice(1, 13).flatMap(line => {
        const match = line.match(/(?:\/src\/([\w/.-]+\.[jt]sx?)|\/assets\/([\w.-]+\.js)):(\d+):(\d+)/);
        return match ? [`${match[1] ? `src/${match[1]}` : `assets/${match[2]}`}:${match[3]}:${match[4]}`] : [];
      });
    }
  } catch { /* Hostile error getters never escape the diagnostic boundary. */ }
  return { type, message: type === 'AbortError' ? '操作已取消' : '模块报告错误；未采集原始错误文本', stack };
}
export function safeText(value: string, limit = 4096): string {
  return redactSensitiveText(value.slice(0, limit)).slice(0, limit);
}
/** Route templates, never query strings, search terms, usernames or arbitrary paths. */
export function safeRoute(path: string): string {
  const clean = path.split(/[?#]/)[0];
  if (!/^\/(?:api\/)?(?:auth\/(?:session|login|logout|password|me)|me\/settings|ass\/(?:empty|import|export|split|styles)|organizations(?:\/\d+(?:\/(?:members(?:\/\d+)?|leave|style-templates(?:\/\d+)?|projects(?:\/\d+(?:\/(?:document|split|styles|archive|restore))?)?))?)?)$/.test(clean)) return 'other';
  return clean.replace(/\/\d+(?=\/|$)/g, '/:id');
}
export function safeContext(context: Context): Context {
  return { page: /^[a-z-]{1,40}$/.test(context.page) ? context.page : 'unknown',
    ...(Number.isSafeInteger(context.organizationId) ? { organizationId: context.organizationId } : {}),
    ...(Number.isSafeInteger(context.projectId) ? { projectId: context.projectId } : {}) };
}
/** Account metadata is allowed; never serialize a complete user or organization object. */
export function safeAccount(account: AccountStatus): AccountStatus {
  const organization = account.organization;
  return { id: account.id, username: safeText(account.username, 150), is_dev: account.is_dev === true,
    organization: organization ? { id: organization.id, name: safeText(organization.name, 200),
      role: organization.role === 'organizer' || organization.role === 'member' ? organization.role : null,
      can_manage: organization.can_manage === true } : null };
}
const cue = (v: CueFields): CueFields => ({ text: safeText(v.text), start_ms: v.start_ms, end_ms: v.end_ms, style_id: safeText(v.style_id, 100) });
const draft = (v: TimeDraft): TimeDraft => ({ startText: safeText(v.startText, 40), endText: safeText(v.endText, 40), selectedId: v.selectedId && safeText(v.selectedId, 100) });
const fieldNames = new Set(['name', 'Fontname', 'Fontsize', 'PrimaryColour', 'SecondaryColour', 'OutlineColour', 'BackColour', 'Bold', 'Italic', 'Underline', 'StrikeOut', 'ScaleX', 'ScaleY', 'Spacing', 'Angle', 'BorderStyle', 'Outline', 'Shadow', 'Alignment', 'MarginL', 'MarginR', 'MarginV', 'Encoding', 'play_res_x', 'play_res_y', 'scaled_border_and_shadow']);
export function safeData(input: EventData): EventData {
  const out: EventData = {};
  if (input.batch) {
    out.batch = safeBatch(input.batch);
    if (typeof input.operationId === 'string') out.operationId = safeText(input.operationId, 100);
    return out; // A batch cannot carry ordinary before/after bodies or other payloads.
  }
  for (const key of ['status', 'durationMs', 'revision', 'count'] as const) if (typeof input[key] === 'number' && Number.isFinite(input[key])) out[key] = input[key];
  for (const key of ['operationId', 'requestId', 'method', 'reason', 'cueId', 'styleId'] as const) if (typeof input[key] === 'string') out[key] = safeText(input[key], 100);
  if (input.route) out.route = safeRoute(input.route);
  if (input.before) out.before = cue(input.before);
  if (input.after) out.after = cue(input.after);
  if (input.draftBefore) out.draftBefore = draft(input.draftBefore);
  if (input.draftAfter) out.draftAfter = draft(input.draftAfter);
  if (input.error) out.error = { type: /^[A-Za-z]{1,40}$/.test(input.error.type) ? input.error.type : 'Error', message: '模块报告错误；未采集原始错误文本', stack: input.error.stack.filter(line => /^(?:src\/[\w/.-]+\.[jt]sx?|assets\/[\w.-]+\.js):\d+:\d+$/.test(line)).slice(0, 12) };
  if (input.fields) out.fields = Object.fromEntries(Object.entries(input.fields).filter(([key]) => fieldNames.has(key)).slice(0, 40).map(([key, value]) => [key, typeof value === 'string' ? safeText(value, 200) : value]));
  return out;
}

/** Project once before JSON encoding; raw long strings never reach the byte counter. */
export function safeBatch(input: BatchEvent): BatchEvent | undefined {
  if (!['time_shift', 'timing_post_processing', 'replace_all', 'qc_fix'].includes(input.kind)
    || !['apply', 'undo', 'redo'].includes(input.direction)
    || !Number.isSafeInteger(input.affectedCueCount) || input.affectedCueCount < 1) return;
  let changed = false;
  const text = (value: string, limit: number) => {
    const safe = safeText(value, limit).slice(0, limit); changed ||= safe !== value; return safe;
  };
  const samples = input.samples.slice(0, Math.min(8, input.affectedCueCount));
  let result: BatchChange;
  if (input.kind === 'qc_fix') {
    // QC can rename credential labels; never retain any before/after text or parameters.
    result = { kind: 'qc_fix', affectedCueCount: input.affectedCueCount, samples: [] };
  } else if (input.kind === 'time_shift' || input.kind === 'timing_post_processing') {
    if (input.kind === 'time_shift' && (!['all', 'selection'].includes(input.scope) || !Number.isSafeInteger(input.offsetMs))) return;
    const timing = (value: TimingSample['before']) => ({ start_ms: value.start_ms, end_ms: value.end_ms });
    result = { ...(input.kind === 'time_shift' ? { kind: input.kind, scope: input.scope, offsetMs: input.offsetMs } : { kind: input.kind }), affectedCueCount: input.affectedCueCount,
      samples: (samples as TimingSample[]).map(sample => ({ cueId: text(sample.cueId, 100), before: timing(sample.before), after: timing(sample.after) })) };
  } else {
    if (!Number.isSafeInteger(input.replacementCount) || input.replacementCount < 1) return;
    result = { kind: 'replace_all', query: text(input.query, 256), replacement: text(input.replacement, 256),
      replacementCount: input.replacementCount, affectedCueCount: input.affectedCueCount,
      samples: (samples as TextSample[]).map(sample => ({ cueId: text(sample.cueId, 100),
        beforeText: text(sample.beforeText, BATCH_SAMPLE_TEXT_LIMIT), afterText: text(sample.afterText, BATCH_SAMPLE_TEXT_LIMIT) })) };
  }
  return { ...result, direction: input.direction, sampledCueCount: result.samples.length, omittedCueCount: input.affectedCueCount - result.samples.length,
    ...(input.sampleBudgetReduced ? { sampleBudgetReduced: true } : {}),
    ...(changed || input.safetyTruncated ? { safetyTruncated: true } : {}) };
}
