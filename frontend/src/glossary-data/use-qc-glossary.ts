import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageError, describe } from '../contracts/messages';
import type { JsonRequest } from '../contracts/http';
import type { QcGlossarySnapshot } from '../contracts/qc-rules';

/** Complete effective glossary, independent of the browser's filtered/paged view. */
export function useQcGlossary(request: JsonRequest | undefined, organizationId: number | undefined, projectId: number | undefined, enabled: boolean) {
  const resource = useMemo(() => ({ sequence: 0, stamp: '' }), [request, organizationId, projectId, enabled]);
  const [, render] = useState(0);
  const refresh = useCallback(async () => {
    const serial = ++resource.sequence;
    if (!enabled || organizationId === undefined || projectId === undefined) return null;
    try {
      if (!request) throw new MessageError(describe('qcRules.glossaryUnavailable', '术语表读取未完成，请重查后导出。'));
      const value = await request<QcGlossarySnapshot>(`/organizations/${organizationId}/projects/${projectId}/glossary/qc-snapshot`);
      if (serial !== resource.sequence) return null;
      resource.stamp = JSON.stringify(value); render(value => value + 1); return value;
    } catch (error) {
      if (serial !== resource.sequence) return null;
      resource.stamp = 'unavailable'; render(value => value + 1); throw error;
    }
  }, [request, organizationId, projectId, enabled, resource]);
  const invalidate = useCallback(() => { resource.sequence++; resource.stamp = 'changed'; render(value => value + 1); void refresh().catch(() => {}); }, [resource, refresh]);
  useEffect(() => {
    if (!enabled || projectId === undefined) return () => { resource.sequence++; };
    const observe = () => { if (document.visibilityState === 'visible') void refresh().catch(() => {}); };
    observe();
    const timer = window.setInterval(observe, 30000);
    window.addEventListener('focus', observe); document.addEventListener('visibilitychange', observe);
    return () => { resource.sequence++; clearInterval(timer); window.removeEventListener('focus', observe); document.removeEventListener('visibilitychange', observe); };
  }, [refresh, projectId, enabled, resource]);
  const getStamp = useCallback(() => resource.stamp, [resource]);
  return { stamp: resource.stamp, getStamp, refresh, invalidate };
}
