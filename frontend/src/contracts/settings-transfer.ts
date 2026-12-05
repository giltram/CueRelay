import type { PersonalPreferences } from './personal-settings';

export type SettingsScope = 'personal' | 'organization' | 'project';
export type SettingsSection = 'language' | 'display' | 'shortcuts' | 'qc' | 'speakers' | 'templates' | 'styles' | 'script' | 'glossary' | 'permissions';
export interface SettingsBundle {
  format: 'cuerelay-settings'; version: 1; scope: SettingsScope; exported_at: string;
  sections: Partial<Record<SettingsSection, unknown>>;
}
export interface SettingsPreviewSection {
  key: SettingsSection; allowed: boolean; added?: number; updated?: number; unchanged?: number;
  changed?: boolean; creates_project_copy?: boolean;
  conflicting_originals?: string[];
}
export interface SettingsPreview { token: string; sections: SettingsPreviewSection[] }
export interface SettingsImportResult { sections: SettingsSection[]; personal: Partial<PersonalPreferences> | null }
