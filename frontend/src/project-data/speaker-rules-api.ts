import type { JsonRequest } from '../contracts/http';
import type { SpeakerRule, SpeakerRules } from '../contracts/speaker-rules';

export function speakerRulesApi(request: JsonRequest, organizationId: number, projectId?: number) {
  const path = `/organizations/${organizationId}${projectId === undefined ? '' : `/projects/${projectId}`}/speaker-rules`;
  return {
    read: async () => (await request<{ speaker_rules: SpeakerRules }>(path)).speaker_rules,
    save: async (version: number, rules: SpeakerRule[]) =>
      (await request<{ speaker_rules: SpeakerRules }>(path, 'PUT', { version, rules })).speaker_rules,
  };
}
