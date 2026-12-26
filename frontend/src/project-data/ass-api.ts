import { describe, MessageError, messagesFromWire } from "../contracts/messages";
import { diagnosticFetch, responseRequestId } from '../diagnostics/http';
import type { AssDocument, SplitRequest, SplitResult } from '../contracts/subtitles';
import { documentV2 } from './document-version';
import type { AssFormatIssue } from '../contracts/subtitle-qc';
import type { AssCompatibilityReport } from '../contracts/ass-compatibility';

export class AssImportError extends MessageError {
  constructor(readonly report: AssCompatibilityReport) {
    super(messagesFromWire(report.issues));
  }
}

export async function inspectAss(document: AssDocument, signal?: AbortSignal): Promise<AssFormatIssue[]> {
  const response = await checked(await diagnosticFetch('/api/ass/inspect', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document }), signal,
  }));
  return (await response.json()).issues;
}

async function checked(response: Response, importing = false): Promise<Response> {
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  const message = body?.issues?.length ? messagesFromWire(body.issues) : body?.detail
    || describe("projectData.assConversionFailedHttpValue", "ASS 转换失败（HTTP {{v0}}）", { v0: response.status });
  const error = importing && response.status === 422 && body?.issues?.length && typeof body.report_truncated === 'boolean'
    ? new AssImportError({ issues: body.issues, truncated: body.report_truncated }) : new MessageError(message);
  throw Object.assign(error, { requestId: responseRequestId(response) });
}

export async function loadEmptyDocument(): Promise<AssDocument> {
  const response = await checked(await diagnosticFetch('/api/ass/empty'));
  return documentV2((await response.json()).document);
}

export async function importAss(file: File): Promise<AssDocument> {
  if (file.size > 1024 * 1024) throw new MessageError(describe("projectData.assFilesMustNotExceed1mibTheOriginal", "ASS 文件不能超过 1MiB，原件仍保留在本地"));
  let source: string;
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  } catch {
    throw new MessageError(describe("projectData.onlyUtf8AssWithOrWithoutBom", "仅支持 UTF-8 ASS（可含 BOM），请保留原件并另存编码后重试"));
  }
  const response = await checked(await diagnosticFetch('/api/ass/import', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source }),
  }), true);
  return documentV2((await response.json()).document);
}

/** Also used for preview: one backend serializer, no frontend ASS generation. */
export async function exportAss(document: AssDocument, signal?: AbortSignal): Promise<string> {
  const response = await checked(await diagnosticFetch('/api/ass/export', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document }), signal,
  }));
  return response.text();
}

export function downloadFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  // Allow the browser to consume the URL before releasing it.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Pure conversion for both project and local workspaces; never persists. */
export async function splitAss(request: SplitRequest, signal?: AbortSignal): Promise<SplitResult> {
  const response = await checked(await diagnosticFetch('/api/ass/split', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal,
  }));
  return response.json();
}

export type PasteField = 'start_ms' | 'end_ms' | 'style_id' | 'text';
export async function copyAssLines(document: AssDocument, ids: string[]): Promise<string> {
  const response = await checked(await diagnosticFetch('/api/ass/clipboard', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document, ids }),
  }));
  return (await response.json()).text;
}

export async function pasteAssLines(document: AssDocument, text: string, active_id: string | null, ids: string[], fields: PasteField[] | null): Promise<{ document: AssDocument; selected_ids: string[]; overwritten_ids: string[] }> {
  const response = await checked(await diagnosticFetch('/api/ass/clipboard', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document, text, active_id, ids, fields }),
  }));
  const result = await response.json();
  const next = documentV2(result.document);
  // Overwrites must identify even equal-value writes; inferring targets loses drafts.
  const targets: unknown = result.overwritten_ids;
  const originalIds = new Set(document.cues.map(cue => cue.id));
  const nextIds = new Set(next.cues.map(cue => cue.id));
  if (fields !== null && (!Array.isArray(targets) || !targets.length
    || !targets.every(id => typeof id === 'string' && id.length > 0 && originalIds.has(id) && nextIds.has(id))
    || new Set(targets).size !== targets.length)) {
    throw new MessageError(describe("projectData.clipboardOverwriteTargetsRequired", "剪贴板响应缺少有效覆盖目标；请同步升级前后端后重试。当前稿件和草稿已保留。"));
  }
  return { ...result, document: next, overwritten_ids: fields === null ? [] : targets as string[] };
}
