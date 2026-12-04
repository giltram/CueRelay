import type { MediaManifest } from '../contracts/projects';

export interface ProjectPosition {
  selectedCueId: string | null;
  playbackMs: number;
}

/** Personal browser state, independent of subtitle revisions, drafts and media handles. */
export function projectPositionKey(actorId: number, organizationId: number, projectId: number, media: MediaManifest): string {
  return `cuerelay:project-position:v1:${actorId}:${organizationId}:${projectId}:${media.sha256}:${media.size}`;
}

function isPosition(value: unknown): value is ProjectPosition {
  if (!value || typeof value !== 'object') return false;
  const position = value as ProjectPosition;
  return (position.selectedCueId === null || typeof position.selectedCueId === 'string' && position.selectedCueId.length > 0)
    && typeof position.playbackMs === 'number' && Number.isFinite(position.playbackMs)
    && position.playbackMs >= 0 && position.playbackMs < 36_000_000;
}

export function readProjectPosition(key?: string): ProjectPosition | null {
  if (!key) return null;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isPosition(value) ? { selectedCueId: value.selectedCueId, playbackMs: value.playbackMs } : null;
  } catch { return null; }
}

export function rememberProjectPosition(key: string | undefined, position: ProjectPosition): void {
  if (!key || !isPosition(position)) return;
  try { localStorage.setItem(key, JSON.stringify(position)); }
  catch { /* Optional browser storage must not interrupt editing or playback. */ }
}
