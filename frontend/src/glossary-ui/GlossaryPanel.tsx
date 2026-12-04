import { t } from "../i18n";
import { useLocale } from "../i18n/react";
import type { JsonRequest } from '../contracts/http';
import { useGlossary } from '../glossary-data/use-glossary';
import { ProjectGlossaryActions } from './ProjectGlossaryActions';
import { GlossaryBrowser } from './GlossaryBrowser';

export function GlossaryPanel({ request, organizationId, projectId, enabled, editable, canFork = editable, canInsert, onInsert, onChanged }: {
  request: JsonRequest; organizationId: number; projectId: number; enabled: boolean; editable: boolean; canFork?: boolean;
  onChanged?: () => void; canInsert: boolean; onInsert: (translation: string) => void;
}) {
  useLocale();
  const store = useGlossary(request, organizationId, projectId, enabled, onChanged);
  return <aside className="glossary-panel" aria-label={t("glossaryUi.glossary")} data-glossary>
    <h2>{t("glossaryUi.glossary")}</h2>
    {canFork && <ProjectGlossaryActions store={store} canFork={canFork} />}
    <GlossaryBrowser store={store} editable={enabled && editable && !store.data?.archived && store.data?.uses_organization_default === false}
      canInsert={canInsert && !store.data?.archived} onInsert={onInsert} />
  </aside>;
}
