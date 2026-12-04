import type { AssDocument } from './subtitles';

export interface ReferenceCue { start_ms: number; end_ms: number; text: string }
export interface ProjectReference { version: number; cues: ReferenceCue[] | null }

export interface MediaManifest { sha256: string; size: number; duration_ms: number }
export interface ProjectSummary {
  id: number; organization_id: number; name: string; description: string;
  status: 'active' | 'archived'; revision: number; created_at: string; updated_at: string;
  updated_by: { username: string };
  archived_at: string | null; archived_by: { username: string } | null;
}
export interface ProjectDetail extends ProjectSummary { qc_rules?: import('./qc-rules').VersionedQcRules; speaker_rules?: import('./speaker-rules').SpeakerRules; reference?: ProjectReference; effective_permissions?: import('./permissions').EffectivePermissions; media: MediaManifest; document: AssDocument }
export interface ProjectPage { projects: ProjectSummary[]; total: number; page: number; has_more: boolean }

/** In-memory workspace contract; baseline/history references never enter HTTP. */
export interface ProjectSaveRequest {
  document: AssDocument;
  revision: number;
  baseDocument: AssDocument;
  requiredStyleIds: readonly string[];
}
export interface ProjectSaveResult { project: ProjectSummary; document: AssDocument }
