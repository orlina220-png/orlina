// Controlled load test for the LOCAL Pages + backend stack only (wrangler dev on 127.0.0.1).
// Usage: node scripts/load-test-local.mjs http://127.0.0.1:8788 /shop
// Each stage sends `rounds` waves of `concurrency` parallel requests. "miss" waves use unique
// cache keys so every request reaches the backend Durable Object; "hit" waves reuse one URL
// so the Pages edge copy answers. The run stops when a stage's error rate exceeds 2%.
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:8788');
const path = process.argv[3] ?? '/';
assert.equal(base.hostname, '127.0.0.1', 'Load tests may only target the local loopback stack');

const stages = [10, 50, 100, 250, 500];
const rounds = 3;
const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

async function hit(url) {
  const started = performance.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    await response.arrayBuffer();
    return {
      ms: performance.now() - started,
      ok: response.status === 200,
      cache: response.headers.get('X-Orlina-Edge-Cache'),
    };
  } catch {
    return { ms: performance.now() - started, ok: false };
  }
}

const warmUrl = new URL(path, base);
warmUrl.searchParams.set('_rsc', 'local-load-test-warm');
for (const mode of ['miss', 'hit']) {
  if (mode === 'hit') {
    await hit(warmUrl);
    assert.equal((await hit(warmUrl)).cache, 'HIT', 'Expected the selected route to be cacheable');
  }
  console.log(`\n${mode.toUpperCase()} ${path}`);
  console.log('concurrency  requests  errors  cache%  rps     p50ms  p95ms  p99ms');
  for (const concurrency of stages) {
    const results = [];
    const started = performance.now();
    for (let round = 0; round < rounds; round += 1) {
      const wave = Array.from({ length: concurrency }, (_, index) => {
        if (mode === 'hit') return hit(warmUrl);
        const url = new URL(path, base);
        url.searchParams.set('_rsc', `local-load-test-${Date.now()}-${round}-${index}`);
        return hit(url);
      });
      results.push(...await Promise.all(wave));
    }
    const seconds = (performance.now() - started) / 1000;
    const times = results.map((r) => r.ms).sort((a, b) => a - b);
    const errors = results.filter((r) => !r.ok).length;
    console.log([
      String(concurrency).padEnd(12), String(results.length).padEnd(9), String(errors).padEnd(7),
      (100 * results.filter(({ cache }) => cache === mode.toUpperCase()).length / results.length).toFixed(1).padEnd(7),
      (results.length / seconds).toFixed(1).padEnd(7), percentile(times, 50).toFixed(0).padEnd(6),
      percentile(times, 95).toFixed(0).padEnd(6), percentile(times, 99).toFixed(0),
    ].join(' '));
    if (errors / results.length > 0.02) {
      console.log(`Stopped: error rate ${(100 * errors / results.length).toFixed(1)}% exceeded 2%.`);
      break;
    }
  }
}
