import type { Fence } from './schema';

const generationCookie = 'cuerelay_diagnostic_generation';
const legacyCookie = 'cuerelay_diagnostic_identity';
const sessionPrefix = 'session-';

export function isDiagnosticCookie(name: string | undefined) {
  return name === generationCookie || name === legacyCookie;
}

export function diagnosticEpoch(generation: string) {
  return /^[0-9a-f]{32}$/.test(generation) ? sessionPrefix + generation : undefined;
}

export function browserDiagnosticEpoch(allowLegacy = true): string | undefined {
  if (typeof document === 'undefined') return;
  try {
    const cookies = document.cookie.split(';').map(part => part.trimStart());
    const read = (name: string) => cookies.find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
    const generation = read(generationCookie);
    if (generation !== undefined) return diagnosticEpoch(generation);
    if (!allowLegacy) return;
    // A pre-upgrade session keeps its generation and its rows until login or logout.
    const legacy = read(legacyCookie)?.match(/^(?:anonymous|[1-9][0-9]*)\.([0-9a-f]{32})$/);
    if (legacy) return sessionPrefix + legacy[1];
  } catch { /* Cookie access can be unavailable in sandboxed documents. */ }
}

export function fenceBrowserEpoch(fence: Fence | undefined) {
  // The previous control format used the browser epoch directly as its fence ID.
  return fence?.browserEpoch ?? (fence?.epoch.startsWith(sessionPrefix) ? fence.epoch : undefined);
}

export function sameFence(a: Fence | undefined, b: Fence | undefined) {
  return a?.owner === b?.owner && a?.epoch === b?.epoch;
}
