const input = document.querySelector('input')!;
// Development-only page, never imported by the product.
Object.assign(window, { runBenchmark: (duration: number) => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./probe.worker.ts', import.meta.url), { type: 'module' });
  const started = performance.now();
  let last = started, maxTimerGapMs = 0;
  const timer = setInterval(() => { const now = performance.now(); maxTimerGapMs = Math.max(maxTimerGapMs, now-last); last=now; }, 16);
  const stop = () => { clearInterval(timer); worker.terminate(); };
  worker.onerror = event => { stop(); reject(new Error(event.message)); };
  worker.onmessage = ({ data }) => {
    stop();
    if (data.error) reject(new Error(data.error));
    else resolve({ ...data, elapsedMs: performance.now()-started, maxTimerGapMs });
  };
  worker.postMessage({ file: input.files![0], duration });
}) });
