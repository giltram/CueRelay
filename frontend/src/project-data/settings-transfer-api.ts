import type { JsonRequest } from '../contracts/http';
import type { SettingsBundle, SettingsImportResult, SettingsPreview, SettingsScope, SettingsSection } from '../contracts/settings-transfer';
import { describe, MessageError } from '../contracts/messages';

export const settingsFileLimit = 2 * 1024 * 1024;

export function settingsTransferApi(request: JsonRequest, scope: SettingsScope, organizationId?: number, projectId?: number) {
  const prefix = scope === 'personal' ? '/me' : `/organizations/${organizationId}${scope === 'project' ? `/projects/${projectId}` : ''}`;
  const base = `${prefix}/settings-transfer`;
  return {
    export: () => request<{ bundle: SettingsBundle }>(`${base}/export`),
    preview: (bundle: unknown) => request<SettingsPreview>(`${base}/preview`, 'POST', { bundle }),
    apply: (bundle: unknown, sections: SettingsSection[], token: string) =>
      request<SettingsImportResult>(`${base}/apply`, 'POST', { bundle, sections, token }),
  };
}

/** Decode in the browser; the backend owns schema and business validation. */
export async function readSettingsFile(file: File): Promise<unknown> {
  if (file.size > settingsFileLimit) throw new MessageError(describe('settingsTransfer.tooLarge', '设置文件不能超过 2 MiB。'));
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    return JSON.parse(text);
  } catch {
    throw new MessageError(describe('settingsTransfer.invalidFile', '设置文件格式无效或版本不受支持。'));
  }
}
