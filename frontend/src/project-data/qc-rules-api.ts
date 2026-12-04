import type { JsonRequest } from '../contracts/http';
import type { QcRules, VersionedQcRules } from '../contracts/qc-rules';
export function qcRulesApi(request: JsonRequest, organizationId: number, projectId?: number) {
  const path = `/organizations/${organizationId}${projectId === undefined ? '' : `/projects/${projectId}`}/qc-rules`;
  return {
    read: async () => (await request<{ qc_rules: VersionedQcRules }>(path)).qc_rules,
    save: async (version: number, rules: QcRules) => (await request<{ qc_rules: VersionedQcRules }>(path, 'PUT', { version, rules })).qc_rules,
  };
}
