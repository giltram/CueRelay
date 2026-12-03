// Development-only caller of the retained reload API. Not a production recovery flow:
// it intentionally has no App leave guard and must only be used by isolated fixtures.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createAccountApi } from '../src/account-ui/api';
import { useWorkspace } from '../src/app-workspace/use-workspace';
import { EditorWorkbench } from '../src/workspace-ui/EditorWorkbench';
import { draftScope } from '../src/workspace-drafts/model';
import '../src/styles.css';

const api = createAccountApi(() => {});
const route = { kind: 'project', organizationId: 1, projectId: 7 } as const;

function Probe() {
  const state = useWorkspace(route, api.request, true, 1);
  const [result, setResult] = useState('idle');
  const workspace = state.workspace;
  const project = workspace?.project;
  async function reload() {
    setResult('pending');
    try { setResult(await state.reload() === false ? 'retained' : 'replaced'); }
    catch { setResult('failed'); }
  }
  return <>
    <button onClick={() => void reload()}>验证项目重载</button>
    <output data-reload-result={result} data-generation={workspace?.generation}>{result}</output>
    {workspace && project && <EditorWorkbench key={workspace.generation} project={project}
      mediaOwnerId={state.accessDenied ? undefined : 1} onSave={state.save}
      readOnly={state.accessDenied || project.status === 'archived' || project.effective_permissions?.edit_subtitles === false}
      draftScope={draftScope(1, 1, 7)} onCheckDraftRevision={state.checkDraftRevision} />}
  </>;
}

createRoot(document.getElementById('root')!).render(<Probe />);
