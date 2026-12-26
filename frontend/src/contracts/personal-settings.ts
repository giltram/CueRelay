import type shortcuts from '../../../shared/timing-shortcuts.json';
import type languages from '../../../shared/languages.json';

/** Account preferences; portable file groups are explicitly selected by settings-transfer. */
export interface PersonalPreferences {
  language_preference?: 'system' | 'en-XA' | keyof typeof languages;
  shortcut_overrides: Partial<Record<keyof typeof shortcuts, string[]>>;
  mouse_sets_cue_boundary: boolean;
  slow_audition_rate: number;
  audio_display_mode: 'waveform' | 'spectrum';
  show_keyframes: boolean;
  show_video_keyframes: boolean;
  show_auto_timing: boolean;
}
