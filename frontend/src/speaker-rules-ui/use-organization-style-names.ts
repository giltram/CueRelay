import { useEffect, useMemo, useRef, useState } from 'react';
import type { JsonRequest } from '../contracts/http';
import { templateApi } from '../project-data/styles-api';

/** Advisory lookup only; failed or obsolete reads must never report a missing style. */
export function useOrganizationStyleNames(request: JsonRequest, organizationId: number, enabled: boolean) {
  const api = useMemo(() => templateApi(request, organizationId), [request, organizationId]);
  const [snapshot, setSnapshot] = useState<{ api: typeof api; names: ReadonlySet<string> }>();
  const sequence = useRef(0);
  useEffect(() => {
    setSnapshot(undefined);
    return () => { sequence.current++; };
  }, [api, enabled]);

  async function refresh() {
    if (!enabled) return;
    const epoch = ++sequence.current;
    setSnapshot(undefined);
    try {
      const templates = await api.list();
      if (epoch === sequence.current) setSnapshot({ api, names: new Set(templates.map(template => template.name)) });
    } catch {
      // The rule is still saveable when the optional lookup is unavailable.
    }
  }

  return { names: enabled && snapshot?.api === api ? snapshot.names : undefined, refresh };
}
