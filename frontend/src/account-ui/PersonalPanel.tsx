import slowRates from '../../../shared/audio-audition-rates.json';
import { shortcutName } from '../i18n/shortcuts';
import { useMessageState, useLocale } from '../i18n/react';
import { describe, MessageError } from "../contracts/messages";
import { msg, t } from "../i18n";
import { HeaderNotice } from '../page-ui/PageLayout';
import { captureDiagnosticOrigin, reportFailure } from '../diagnostics/errors';
import { useEffect, useState } from 'react';
import { type AccountRequest, type Settings } from './api';
import { bindingFor, effectiveBindings, shortcutDefaults, timingActions, validateOverrides, type ShortcutOverrides, type TimingShortcut } from '../workspace-ui/timing-shortcuts';

type ShortcutDrafts = Partial<Record<TimingShortcut, string>>;

function formatShortcutDrafts(overrides: ShortcutOverrides): ShortcutDrafts {
  return Object.fromEntries(Object.entries(overrides).map(([action, bindings]) => [action, bindings.join(', ')]));
}

function parseShortcutDrafts(drafts: ShortcutDrafts): ShortcutOverrides {
  return Object.fromEntries(Object.entries(drafts).map(([action, text]) => [action, text.split(',').map(key => key.trim()).filter(Boolean)]));
}

export function PersonalPanel({ request: api, settings, onSettings, imported, onImportedConsumed, onBusyChange }: {
  request: AccountRequest;
  settings: Settings; onSettings: (changes: Partial<Settings>) => void;
  imported?: Partial<Settings>;
  onImportedConsumed?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  useLocale();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [shortcutDrafts, setShortcutDrafts] = useState<ShortcutDrafts>(() => formatShortcutDrafts(settings.shortcut_overrides));
  const [showVideoKeyframes, setShowVideoKeyframes] = useState(settings.show_video_keyframes);
  const [showKeyframes, setShowKeyframes] = useState(settings.show_keyframes);
  // Undefined follows accepted settings; an explicit boolean is a local unsaved edit.
  const [autoTimingDraft, setAutoTimingDraft] = useState<boolean>();
  const showAutoTiming = autoTimingDraft ?? settings.show_auto_timing ?? false;
  const [slowRateDraft, setSlowRateDraft] = useState<number>();
  const slowRate = slowRateDraft ?? settings.slow_audition_rate ?? 0.75;
  const [audioMode, setAudioMode] = useState(settings.audio_display_mode);
  const [mouseBoundary, setMouseBoundary] = useState(settings.mouse_sets_cue_boundary);
  const [recording, setRecording] = useState<TimingShortcut | null>(null);
  const [message, setMessage] = useMessageState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => {
    if (!imported) return;
    if (imported.shortcut_overrides !== undefined) { setShortcutDrafts(formatShortcutDrafts(imported.shortcut_overrides)); setRecording(null); }
    if (imported.mouse_sets_cue_boundary !== undefined) setMouseBoundary(imported.mouse_sets_cue_boundary);
    if (imported.slow_audition_rate !== undefined) setSlowRateDraft(undefined);
    if (imported.audio_display_mode !== undefined) setAudioMode(imported.audio_display_mode);
    if (imported.show_keyframes !== undefined) setShowKeyframes(imported.show_keyframes);
    if (imported.show_video_keyframes !== undefined) setShowVideoKeyframes(imported.show_video_keyframes);
    if (imported.show_auto_timing !== undefined) setAutoTimingDraft(undefined);
    onImportedConsumed?.();
  }, [imported, onImportedConsumed]);
  async function run(action: () => Promise<void>) {
    const origin = captureDiagnosticOrigin();
    setMessage(''); setBusy(true);
    try { await action(); setMessage(msg("accountUi.saved")); } catch (reason) { reportFailure('account-ui', 'handled_error', reason, origin); setMessage(reason as Error); }
    finally { setBusy(false); }
  }
  return <div className="settings-sections">
    <form className="account-form" onSubmit={event => { event.preventDefault(); void run(async () => {
      if (newPassword !== confirmation) throw new MessageError(describe("accountUi.theNewPasswordsDoNotMatch", "两次输入的新密码不一致。"));
      await api('/auth/password', 'POST', { old_password: oldPassword, new_password: newPassword, new_password_confirmation: confirmation });
      setOldPassword(''); setNewPassword(''); setConfirmation('');
    }); }}>
      <label>{t("accountUi.currentPassword")}<input type="password" autoComplete="current-password" maxLength={1024} value={oldPassword} required onChange={event => setOldPassword(event.target.value)} /></label>
      <label>{t("accountUi.newPassword")}<input type="password" autoComplete="new-password" placeholder={t("accountUi.atLeast15Characters")} minLength={15} maxLength={1024} value={newPassword} required onChange={event => setNewPassword(event.target.value)} /></label>
      <label>{t("accountUi.confirmNewPassword")}<input type="password" autoComplete="new-password" placeholder={t("accountUi.enterTheNewPasswordAgain")} minLength={15} maxLength={1024} value={confirmation} required onChange={event => setConfirmation(event.target.value)} /></label>
      <button disabled={busy}>{t("accountUi.changePassword")}</button>
    </form>
    <form className="account-form" onSubmit={event => { event.preventDefault(); void run(async () => {
      const slowRateChange = slowRateDraft === undefined ? {} : { slow_audition_rate: slowRateDraft };
      const experimental = autoTimingDraft === undefined ? {} : { show_auto_timing: autoTimingDraft };
      const result = await api<Settings>('/me/settings', 'PATCH', { audio_display_mode: audioMode, show_keyframes: showKeyframes, show_video_keyframes: showVideoKeyframes, ...experimental, ...slowRateChange });
      setAudioMode(result.audio_display_mode); setShowKeyframes(result.show_keyframes); setShowVideoKeyframes(result.show_video_keyframes); setAutoTimingDraft(undefined); setSlowRateDraft(undefined);
      onSettings({ ...(slowRateDraft === undefined ? {} : { slow_audition_rate: result.slow_audition_rate }), audio_display_mode: result.audio_display_mode, show_keyframes: result.show_keyframes, show_video_keyframes: result.show_video_keyframes,
        ...(autoTimingDraft === undefined ? {} : { show_auto_timing: result.show_auto_timing ?? false }) });
    }); }}>
      <h2>{t("accountUi.displaySettings")}</h2>
      <label>{t("accountUi.audioDisplayMode")}<select aria-label={t("accountUi.audioDisplayMode")} value={audioMode} disabled={busy} onChange={event => setAudioMode(event.target.value as Settings['audio_display_mode'])}>
        <option value="spectrum">{t("accountUi.spectrum")}</option><option value="waveform">{t("accountUi.waveform")}</option>
      </select></label>
      <label>{t("accountUi.slowAuditionRate")}<select aria-label={t("accountUi.slowAuditionRate")} value={slowRate} disabled={busy} onChange={event => setSlowRateDraft(Number(event.target.value))}>
        {slowRates.map(rate => <option key={rate} value={rate}>{rate}×</option>)}
      </select></label>
      <label className="personal-checkbox"><input type="checkbox" checked={showKeyframes} disabled={busy} onChange={event => setShowKeyframes(event.target.checked)} />{t("accountUi.showKeyframes")}</label>
      <label className="personal-checkbox"><input type="checkbox" checked={showVideoKeyframes} disabled={busy} onChange={event => setShowVideoKeyframes(event.target.checked)} />{t("accountUi.showVideoKeyframes")}</label>
      <label className="personal-checkbox"><input type="checkbox" checked={showAutoTiming} disabled={busy} aria-describedby="auto-timing-experiment-help" onChange={event => setAutoTimingDraft(event.target.checked)} />{t("accountUi.showAutoTiming")}</label>
      <p id="auto-timing-experiment-help">{t("accountUi.autoTimingExperimentHelp")}</p>
      <p>{t("accountUi.afterSavingReturnToTheWorkspaceToApply")}</p>
      <button disabled={busy}>{t("accountUi.saveDisplaySettings")}</button>
    </form>
    <section className="account-form" aria-label={t("accountUi.shortcuts")}>
      <h2>{t("accountUi.shortcuts")}</h2>
      <label className="personal-checkbox"><input type="checkbox" checked={mouseBoundary} disabled={busy} onChange={event => setMouseBoundary(event.target.checked)} />{t("accountUi.setSubtitleBoundariesWithMouseClicks")}</label>
      <label>{shortcutName('toggle-text-focus')}
        <select aria-label={t("accountUi.toggleSubtitleInputFocus")} disabled={busy}
          value={shortcutDrafts['toggle-text-focus'] ?? shortcutDefaults['toggle-text-focus'].bindings[0]}
          onChange={event => setShortcutDrafts({ ...shortcutDrafts, 'toggle-text-focus': event.target.value })}>
          {shortcutDefaults['toggle-text-focus'].allowed_bindings.map(binding => <option key={binding} value={binding}>{binding}</option>)}
        </select>
      </label>
      <p>{t("accountUi.anOverrideReplacesAllBindingsForTheAction")}</p>
      {timingActions.filter(action => action !== 'toggle-text-focus').map(action => <div className="shortcut-row" key={action}>
        <label>{shortcutName(action)}<input disabled={busy} aria-label={t("accountUi.valueBinding", { v0: shortcutName(action) })} value={shortcutDrafts[action] ?? effectiveBindings(action, parseShortcutDrafts(shortcutDrafts)).join(', ')}
          onChange={event => setShortcutDrafts({ ...shortcutDrafts, [action]: event.target.value })} /></label>
        <button disabled={busy} onClick={() => setRecording(action)}>{recording === action ? t("accountUi.pressAKey") : t("accountUi.record")}</button>
        <button disabled={busy} onClick={() => { const next = { ...shortcutDrafts }; delete next[action]; setShortcutDrafts(next); }}>{t("accountUi.restoreDefault")}</button>
      </div>)}
      {recording && <input disabled={busy} aria-label={t("accountUi.recordShortcut")} autoFocus readOnly value={t("accountUi.pressAKeyCombinationEscToCancel")} onKeyDown={event => {
        event.preventDefault(); event.stopPropagation();
        if (busy) return;
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.repeat) return;
        if (event.code === 'Escape') { setRecording(null); return; }
        if (['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(event.code)) return;
        const next = { ...shortcutDrafts, [recording]: bindingFor(event) };
        const problem = validateOverrides(parseShortcutDrafts(next));
        if (problem) { setMessage(problem); return; }
        setShortcutDrafts(next); setRecording(null); setMessage(msg("accountUi.unsaved"));
      }} />}
      <div className="controls"><button disabled={busy} onClick={() => { setShortcutDrafts({}); setRecording(null); }}>{t("accountUi.restoreAllDefaults")}</button>
        <button disabled={busy} onClick={() => void run(async () => {
          const overrides = parseShortcutDrafts(shortcutDrafts);
          const problem = validateOverrides(overrides); if (problem) throw new MessageError(problem);
          const result = await api<Settings>('/me/settings', 'PATCH', { shortcut_overrides: overrides, mouse_sets_cue_boundary: mouseBoundary });
          setShortcutDrafts(formatShortcutDrafts(result.shortcut_overrides)); setMouseBoundary(result.mouse_sets_cue_boundary);
          onSettings({ shortcut_overrides: result.shortcut_overrides, mouse_sets_cue_boundary: result.mouse_sets_cue_boundary });
        })}>{t("accountUi.saveShortcuts")}</button></div>
    </section>
    {message && <HeaderNotice aria-label={t("accountUi.personalSettingsFeedback")}>{message}</HeaderNotice>}
  </div>;
}
