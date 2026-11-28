"""Apply measurement-only counters to an ISOLATED checkout, never the working tree."""
import sys
from pathlib import Path
root = Path(sys.argv[1]).resolve()
if root == Path(__file__).resolve().parents[3]:
    raise SystemExit('use a disposable checkout')
p = root / 'frontend/src/diagnostics/recorder.ts'
s = p.read_text()
if '__batchRecord' in s:
    raise SystemExit('checkout is already instrumented; use a fresh copy')
s = s.replace('    try {\n      if (scope !== this.version', '    const batchProbeStarted = performance.now();\n    try {\n      if (scope !== this.version', 1)
s = s.replace('    } catch { this.storageFailed = true; }\n  }\n  private prune', '''    } catch { this.storageFailed = true; } finally {
      const probe = (globalThis as any).__batchRecord ??= { calls: 0, ms: 0, maxMs: 0, editorCalls: 0, batchCalls: 0 };
      const ms = performance.now() - batchProbeStarted;
      probe.calls++; probe.ms += ms; probe.maxMs = Math.max(probe.maxMs, ms);
      if (module === 'editor') probe.editorCalls++;
      if ((data as any).batch) probe.batchCalls++;
    }
  }
  private prune''', 1)
assert 'batchProbeStarted' in s and 'probe.calls++' in s
p.write_text(s)
p = root / 'frontend/src/workspace-ui/edit-diagnostics.ts'
s = p.read_text()
s = s.replace("    try {\n      if (this.owner", "    const batchProbeStarted = performance.now();\n    try {\n      if (this.owner", 1)
s = s.replace('    } catch { /* Diagnostics must never change edit behavior. */ }', '''    } catch { /* Diagnostics must never change edit behavior. */ } finally {
      const probe = (globalThis as any).__batchEdit ??= { calls: 0, ms: 0, maxMs: 0 };
      const ms = performance.now() - batchProbeStarted;
      probe.calls++; probe.ms += ms; probe.maxMs = Math.max(probe.maxMs, ms);
    }''', 1)
# Final implementation also performs bounded projection before attaching metadata.
if 'export function prepareBatchOperation' in s:
    s = s.replace('  try {\n    const safe = safeBatch', '  const batchProbeStarted = performance.now();\n  try {\n    const safe = safeBatch', 1)
    s = s.replace('  } catch { return; } // Diagnostics cannot prevent an accepted edit.', '''  } catch { return; } finally {
    const probe = (globalThis as any).__batchPrepare ??= { calls: 0, ms: 0, maxMs: 0 };
    const ms = performance.now() - batchProbeStarted;
    probe.calls++; probe.ms += ms; probe.maxMs = Math.max(probe.maxMs, ms);
  }''', 1)
assert 'probe.calls++' in s
p.write_text(s)
p = root / 'frontend/src/ass-preview/preview-session.ts'
s = p.read_text()
s = s.replace('  private version = 0;', "  private probeSession = ((globalThis as any).__batchPreviewSession = ((globalThis as any).__batchPreviewSession ?? 0) + 1);\n  private version = 0;", 1)
s = s.replace('    const version = ++this.version;', "    const version = ++this.version;\n    (globalThis as any).__batchPreviewCurrent = { session: this.probeSession, version };", 1)
s = s.replace('        if (next.content !== this.content) await this.renderer.setTrack(next.content);', """        const probeDidSetTrack = next.content !== this.content;
        const probeExpected = (globalThis as any).__batchExpected;
        if (probeDidSetTrack) await this.renderer.setTrack(next.content);""", 1)
s = s.replace('        this.content = next.content;', """        this.content = next.content;
        // Record only a real renderer return for this exact action/content/version.
        // A later identical update, stale completion or old ready state cannot pass.
        if (probeDidSetTrack && probeExpected === (globalThis as any).__batchExpected
          && probeExpected?.session === this.probeSession && probeExpected?.version === next.version
          && probeExpected.content === next.content) {
          (globalThis as any).__batchPreview = { at: performance.now(), version: next.version,
            session: this.probeSession, actionId: probeExpected.actionId, contentMatched: true };
        }""", 1)
assert 'probeDidSetTrack' in s and 'contentMatched' in s
p.write_text(s)
# Sampling projection is a separate, small part of command-description construction.
p = root / 'frontend/src/subtitle-model/batch-samples.ts'
if p.exists():
    s = p.read_text().replace('  const size = Math.min(8, count);', '  const batchProbeStarted = performance.now();\n  const size = Math.min(8, count);', 1)
    s = s.replace('  return samples;', '''  const probe = (globalThis as any).__batchSamples ??= { calls: 0, ms: 0, maxMs: 0 };
  const ms = performance.now() - batchProbeStarted;
  probe.calls++; probe.ms += ms; probe.maxMs = Math.max(probe.maxMs, ms);
  return samples;''', 1)
    p.write_text(s)
