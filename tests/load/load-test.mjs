// Zero-dependency Load, Stress, Spike, Data & Resilience Test Suite for AL DALEL
// Usage: node tests/load/load-test.mjs [baseUrl]
const BASE_URL = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/+$/, '');

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx] * 100) / 100;
}

async function runStage(name, concurrency, totalRequests, requestFn) {
  const latencies = [];
  const statuses = new Map();
  let completed = 0;
  let errors = 0;
  const startedAt = performance.now();

  async function worker() {
    while (true) {
      const idx = completed++;
      if (idx >= totalRequests) break;
      const t0 = performance.now();
      try {
        const res = await requestFn(idx);
        const dt = performance.now() - t0;
        latencies.push(dt);
        statuses.set(res.status, (statuses.get(res.status) || 0) + 1);
      } catch {
        errors += 1;
        latencies.push(performance.now() - t0);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalMs = performance.now() - startedAt;
  latencies.sort((a, b) => a - b);
  const rps = Math.round((totalRequests / (totalMs / 1000)) * 10) / 10;

  console.log(`\n[${name}] concurrency=${concurrency}, total=${totalRequests}, time=${Math.round(totalMs)}ms, rps=${rps}`);
  console.log(`  latency(ms): p50=${pct(latencies, 50)} p95=${pct(latencies, 95)} p99=${pct(latencies, 99)} max=${pct(latencies, 100)}`);
  console.log(`  statuses:`, Object.fromEntries([...statuses.entries()].sort((a, b) => a[0] - b[0])), `networkErrors=${errors}`);
  return { rps, p95: pct(latencies, 95), statuses, errors };
}

async function main() {
  console.log(`Running AL DALEL Performance & Resilience Suite against ${BASE_URL}`);

  // 1. Health & Readiness
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  const healthJson = await healthRes.json();
  console.log('\n[Health Check]', healthRes.status, healthJson);

  // 2. Load Test: Public portal API (Brotli cached + ETag)
  const pubInitial = await fetch(`${BASE_URL}/api/portal/public`, {
    headers: { 'Accept-Encoding': 'br, gzip' },
  });
  const etag = pubInitial.headers.get('etag') || '';
  await pubInitial.arrayBuffer();

  await runStage('Load: /api/portal/public (cached br)', 25, 150, async () => {
    const r = await fetch(`${BASE_URL}/api/portal/public`, {
      headers: { 'Accept-Encoding': 'br, gzip' },
    });
    await r.arrayBuffer();
    return r;
  });

  await runStage('Load: /api/portal/public (ETag 304)', 25, 150, async () => {
    const r = await fetch(`${BASE_URL}/api/portal/public`, {
      headers: { 'If-None-Match': etag },
    });
    await r.arrayBuffer();
    return r;
  });

  // 3. Static Asset Delivery (Hero + Blog Cover + Optimized Mod WebP)
  const assets = ['/assets/hero.webp', '/assets/mods/9756.webp', '/assets/blog/commands_usage.jpg'];
  await runStage('Load: Static Optimized Images', 30, 180, async (i) => {
    const r = await fetch(`${BASE_URL}${assets[i % assets.length]}`);
    await r.arrayBuffer();
    return r;
  });

  // 4. Heavy Data & Pagination + Cache-Bust Stress (verifies objects search rate limiter!)
  const queries = ['door', 'باب', 'car', 'fence', 'wall', 'gate', 'light', 'tree'];
  await runStage('Stress: /api/portal/objects (heavy search + 429 guard)', 20, 150, async (i) => {
    const q = i < 100 ? queries[i % queries.length] : `burst-${i}`;
    const page = (i % 3) + 1;
    const r = await fetch(`${BASE_URL}/api/portal/objects?q=${encodeURIComponent(q)}&page=${page}&limit=48`, {
      headers: { 'Accept-Encoding': 'br, gzip' },
    });
    await r.arrayBuffer();
    return r;
  });

  // 5. Security & Auth Gate Failure Checks
  const blogGuest = await fetch(`${BASE_URL}/api/blog/public`);
  const blogViewGuest = await fetch(`${BASE_URL}/api/blog/posts/welcome/view`, { method: 'POST' });
  const adminMetricsGuest = await fetch(`${BASE_URL}/api/portal/admin/metrics`);
  const badUrlDownload = await fetch(`${BASE_URL}/api/portal/items/nonexistent-id-check/download-image`);
  console.log('\n[Security & Failure Checks]');
  console.log(`  /api/blog/public (guest):          ${blogGuest.status} (expected 401), cache=${blogGuest.headers.get('cache-control')}`);
  console.log(`  /api/blog/posts/:slug/view (guest):${blogViewGuest.status} (expected 401)`);
  console.log(`  /api/portal/admin/metrics (guest): ${adminMetricsGuest.status} (expected 401)`);
  console.log(`  /download-image (missing item):    ${badUrlDownload.status} (expected 404)`);
  console.log(`  Security headers: nosniff=${healthRes.headers.get('x-content-type-options')}, referrer=${healthRes.headers.get('referrer-policy')}, x-powered-by=${healthRes.headers.get('x-powered-by') || 'hidden'}`);

  // 6. Spike Test on /api/health
  await runStage('Spike: /api/health', 60, 300, async () => {
    const r = await fetch(`${BASE_URL}/api/health`);
    await r.arrayBuffer();
    return r;
  });

  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
