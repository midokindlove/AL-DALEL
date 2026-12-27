import dns from 'node:dns/promises';
import net from 'node:net';
import type { Request } from 'express';

// ================= BOUNDED SLIDING-WINDOW RATE LIMITER =================
export interface RateLimiter {
  allow: (req: Request) => { allowed: boolean; retryAfterSec: number; remaining: number };
  size: () => number;
}

export function extractClientIp(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}

export function createRateLimiter(opts: {
  windowMs: number;
  maxRequests: number;
  maxEntries?: number;
}): RateLimiter {
  const hits = new Map<string, { count: number; resetAt: number }>();
  const maxEntries = opts.maxEntries ?? 10_000;

  return {
    allow(req: Request) {
      const now = Date.now();
      if (hits.size >= maxEntries) {
        for (const [k, v] of hits) {
          if (v.resetAt <= now) hits.delete(k);
        }
        // Hard cap eviction if still full under distributed IP flood
        while (hits.size >= maxEntries) {
          const oldest = hits.keys().next().value;
          if (!oldest) break;
          hits.delete(oldest);
        }
      }
      const key = extractClientIp(req);
      const cur = hits.get(key);
      if (!cur || cur.resetAt <= now) {
        hits.set(key, { count: 1, resetAt: now + opts.windowMs });
        return { allowed: true, retryAfterSec: 0, remaining: opts.maxRequests - 1 };
      }
      // Refresh LRU insertion order
      hits.delete(key);
      hits.set(key, cur);
      if (cur.count >= opts.maxRequests) {
        const retryAfterSec = Math.max(1, Math.ceil((cur.resetAt - now) / 1000));
        return { allowed: false, retryAfterSec, remaining: 0 };
      }
      cur.count += 1;
      return {
        allowed: true,
        retryAfterSec: 0,
        remaining: Math.max(0, opts.maxRequests - cur.count),
      };
    },
    size() {
      return hits.size;
    },
  };
}

// ================= CONCURRENCY GUARD =================
export interface ConcurrencyGuard {
  acquire: () => boolean;
  release: () => void;
  active: () => number;
}

export function createConcurrencyGuard(maxConcurrent: number): ConcurrencyGuard {
  let count = 0;
  return {
    acquire() {
      if (count >= maxConcurrent) return false;
      count += 1;
      return true;
    },
    release() {
      if (count > 0) count -= 1;
    },
    active() {
      return count;
    },
  };
}

// ================= LIGHTWEIGHT CIRCUIT BREAKER =================
export type BreakerState = 'closed' | 'open' | 'half-open';

export class CircuitBreaker {
  private state: BreakerState = 'closed';
  private failures = 0;
  private openedAtMs = 0;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  readonly name: string;

  constructor(name: string, failureThreshold = 5, resetTimeoutMs = 30_000) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
  }

  canExecute(): boolean {
    if (this.state === 'closed') return true;
    if (this.state === 'open') {
      if (Date.now() - this.openedAtMs >= this.resetTimeoutMs) {
        this.state = 'half-open';
        return true;
      }
      return false;
    }
    return true;
  }

  onSuccess(): void {
    this.failures = 0;
    this.state = 'closed';
  }

  onFailure(): void {
    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.state = 'open';
      this.openedAtMs = Date.now();
    }
  }

  snapshot() {
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      openedAtMs: this.state === 'open' ? this.openedAtMs : null,
    };
  }
}

// ================= TIMEOUT + BACKOFF + JITTER FETCH =================
export async function fetchWithResilience(
  url: string,
  init: RequestInit = {},
  opts: {
    timeoutMs?: number;
    retries?: number;
    baseDelayMs?: number;
    breaker?: CircuitBreaker;
  } = {},
): Promise<Response> {
  const timeoutMs = opts.timeoutMs ?? 6000;
  const retries = opts.retries ?? 0;
  const baseDelayMs = opts.baseDelayMs ?? 150;
  const breaker = opts.breaker;

  if (breaker && !breaker.canExecute()) {
    throw new Error(`Circuit breaker "${breaker.name}" is open`);
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resp.status >= 500 || resp.status === 429) {
        if (attempt < retries) {
          const jitter = Math.floor(Math.random() * 120);
          const delay = baseDelayMs * 2 ** attempt + jitter;
          await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 2000)));
          continue;
        }
        breaker?.onFailure();
        return resp;
      }
      breaker?.onSuccess();
      return resp;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        const jitter = Math.floor(Math.random() * 120);
        const delay = baseDelayMs * 2 ** attempt + jitter;
        await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 2000)));
        continue;
      }
      breaker?.onFailure();
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Upstream request failed');
}

// ================= PRIVATE / LOCAL NETWORK URL GUARD =================
function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIp(address: string): boolean {
  const ip = address.toLowerCase().trim();
  if (net.isIPv4(ip)) return isPrivateIpv4(ip);
  if (net.isIPv6(ip)) {
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80')) return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

export async function validatePublicRemoteUrl(rawUrl: string): Promise<URL | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return null;
  }

  if (net.isIP(host)) {
    return isPrivateIp(host) ? null : parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records.length) return null;
    if (records.some((r) => isPrivateIp(r.address))) return null;
    return parsed;
  } catch {
    return null;
  }
}

// ================= BOUNDED IN-PROCESS RUNTIME METRICS =================
export class RuntimeMetrics {
  private totalRequests = 0;
  private totalErrors = 0;
  private totalRateLimited = 0;
  private readonly samples: number[] = [];
  private sampleIdx = 0;
  private readonly maxSamples = 500;

  record(statusCode: number, durationMs: number): void {
    this.totalRequests += 1;
    if (statusCode >= 500) this.totalErrors += 1;
    if (statusCode === 429) this.totalRateLimited += 1;
    if (this.samples.length < this.maxSamples) {
      this.samples.push(durationMs);
    } else {
      this.samples[this.sampleIdx] = durationMs;
      this.sampleIdx = (this.sampleIdx + 1) % this.maxSamples;
    }
  }

  percentile(p: number): number {
    if (this.samples.length === 0) return 0;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
    return Math.round(sorted[idx] * 100) / 100;
  }

  snapshot() {
    const mem = process.memoryUsage();
    return {
      uptimeSec: Math.round(process.uptime()),
      requests: this.totalRequests,
      errors5xx: this.totalErrors,
      rateLimited429: this.totalRateLimited,
      latencyMs: {
        p50: this.percentile(50),
        p95: this.percentile(95),
        p99: this.percentile(99),
      },
      memoryMb: {
        rss: Math.round((mem.rss / 1048576) * 10) / 10,
        heapUsed: Math.round((mem.heapUsed / 1048576) * 10) / 10,
        heapTotal: Math.round((mem.heapTotal / 1048576) * 10) / 10,
      },
    };
  }
}
