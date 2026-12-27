import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';

export const options = {
  scenarios: {
    load_steady: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '30s', target: 100 },
        { duration: '1m', target: 200 },
        { duration: '20s', target: 0 },
      ],
      exec: 'browsePortal',
    },
    spike_burst: {
      executor: 'ramping-vus',
      startTime: '2m',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 500 },
        { duration: '20s', target: 500 },
        { duration: '10s', target: 0 },
      ],
      exec: 'spikeHealthAndPublic',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<250', 'p(99)<600'],
  },
};

export function browsePortal() {
  const pub = http.get(`${BASE_URL}/api/portal/public`, {
    headers: { 'Accept-Encoding': 'br, gzip' },
  });
  check(pub, { 'public 200': (r) => r.status === 200 });

  const etag = pub.headers['Etag'] || pub.headers['etag'];
  if (etag) {
    const reval = http.get(`${BASE_URL}/api/portal/public`, {
      headers: { 'If-None-Match': etag },
    });
    check(reval, { 'public 304': (r) => r.status === 304 });
  }

  const obj = http.get(`${BASE_URL}/api/portal/objects?q=door&page=1&limit=48`);
  check(obj, { 'objects 200 or 429': (r) => r.status === 200 || r.status === 429 });

  const img = http.get(`${BASE_URL}/assets/hero.webp`);
  check(img, { 'hero 200': (r) => r.status === 200 });
  sleep(0.5);
}

export function spikeHealthAndPublic() {
  const h = http.get(`${BASE_URL}/api/health`);
  check(h, { 'health 200': (r) => r.status === 200 });
  const blogGate = http.get(`${BASE_URL}/api/blog/public`);
  check(blogGate, { 'blog gated 401': (r) => r.status === 401 });
  sleep(0.2);
}
