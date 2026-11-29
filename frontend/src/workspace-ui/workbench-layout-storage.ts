import type { MediaManifest } from '../contracts/projects';

/** Layout preferences belong to this browser, separately from media handles and drafts. */
export function workbenchLayoutKey(actorId: number, organizationId: number, projectId: number, media: MediaManifest): string {
  return `cuerelay:workbench-layout:v1:${actorId}:${organizationId}:${projectId}:${media.sha256}:${media.size}`;
}

function isShare(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function readWorkbenchShare(key?: string): number | null {
  if (!key) return null;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isShare(value) ? value : null;
  } catch { return null; }
}

/** Call only for explicit user adjustments; viewport clamping must not replace the preference. */
export function rememberWorkbenchShare(key: string | undefined, share: number | null): void {
  if (!key) return;
  try {
    if (share === null) localStorage.removeItem(key);
    else if (isShare(share)) localStorage.setItem(key, JSON.stringify(share));
  } catch { /* Browser storage is optional; the current layout remains usable. */ }
}
