import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  CircuitBreaker,
  RuntimeMetrics,
  createConcurrencyGuard,
  createRateLimiter,
  fetchWithResilience,
  validatePublicRemoteUrl,
} from './server/resilience.ts';
import {
  getDiscordBotPresenceCounts,
  stopDiscordPresenceMonitor,
  type BotsPresenceStatus,
} from './server/discordPresence.ts';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  STATE_COOKIE_NAME,
  buildDiscordAvatarUrl,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  deleteSessionsByUserId,
  flushPendingSessionsSaveSync,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  mapDiscordRolesToAppRole,
  renderOAuthCallbackHtml,
  saveSession,
  touchSessionExpiry,
  updateSessionProfile,
  updateSessionTokens,
  updateSessionsByUserId,
  type AppRole,
  type DiscordUserProfile,
} from './server/oauthHelpers.ts';
import {
  BLOG_ROLE_RANK,
  createBlogPost,
  deleteBlogCategory,
  deleteBlogPost,
  flushPendingBlogSaveSync,
  getBlogManageOverview,
  getPublicBlogData,
  incrementBlogPostView,
  resolveUserBlogRole,
  updateBlogPost,
  updateBlogSettings,
  upsertBlogCategory,
} from './server/blogStore.ts';
import {
  BlogCategoryInputSchema,
  BlogPostInputSchema,
  BlogSettingsInputSchema,
  CatalogItemInputSchema,
  CustomPageInputSchema,
  PreauthorizeUserSchema,
  SectionInputSchema,
  UpdateUserRoleSchema,
  formatZodError,
} from './server/schemas.ts';
import type { BlogRole } from './src/types/blog';
import {
  matchesTokenGroups,
  normalizeSearchText,
  tokenizeSearchGroups,
} from './src/lib/search.ts';
import {
  createCatalogItem,
  createCustomPage,
  createSection,
  deleteCatalogItem,
  deleteCustomPage,
  deleteSection,
  deleteTeamUser,
  flushPendingSaveSync,
  getAdminData,
  getDataVersion,
  getEffectiveUserRole,
  getPublicData,
  getPublicItemById,
  incrementItemMetric,
  preauthorizeDiscordUser,
  recordDiscordUserAndResolveRole,
  updateCatalogItem,
  updateCustomPage,
  updateDiscordSettings,
  updateSection,
  updateSiteContent,
  updateTeamUser,
} from './server/dataStore.ts';

dotenv.config();

const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_API_BASE = 'https://discord.com/api/v10';

const app = express();
// Required so Express emits Secure cookies behind the AI Studio HTTPS reverse proxy
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '512kb' }));
app.use(cookieParser());

const runtimeMetrics = new RuntimeMetrics();
const discordBreaker = new CircuitBreaker('discord-api', 5, 30_000);
const imageProxyBreaker = new CircuitBreaker('image-proxy', 6, 20_000);
const objectsSearchLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120, maxEntries: 10_000 });
const authUrlLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 25, maxEntries: 10_000 });
const imageProxyLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, maxEntries: 10_000 });
const metricLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120, maxEntries: 10_000 });
const imageProxyConcurrency = createConcurrencyGuard(10);

// Global security headers + lightweight rolling latency/error metrics
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  const startNs = process.hrtime.bigint();
  res.once('finish', () => {
    if (req.path.startsWith('/api/')) {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      runtimeMetrics.record(res.statusCode, durationMs);
    }
  });
  next();
});

// Cache static bundled media (interiors, vehicles, skins, maps, hero, mods) aggressively for fast repeat visits
app.use(
  '/assets',
  express.static(path.resolve('public/assets'), {
    maxAge: '7d',
    etag: true,
    lastModified: true,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
    },
  }),
);

interface CompressedJsonEntry {
  json: Buffer;
  gzip: Buffer;
  brotli: Buffer | null;
  etag: string;
}

function buildCompressedEntry(payload: unknown, etagSeed?: string): CompressedJsonEntry {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const gzip = zlib.gzipSync(json, { level: 6 });
  const brotli =
    json.length > 2048
      ? zlib.brotliCompressSync(json, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
        })
      : null;
  const hash =
    etagSeed ||
    crypto.createHash('sha1').update(json).digest('hex').slice(0, 16);
  return { json, gzip, brotli, etag: `"${hash}"` };
}

function sendCompressedEntry(
  req: Request,
  res: Response,
  entry: CompressedJsonEntry,
  cacheControl = 'no-cache',
): void {
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('ETag', entry.etag);
  res.setHeader('Vary', 'Accept-Encoding');
  if (req.headers['if-none-match'] === entry.etag) {
    res.status(304).end();
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  if (acceptEnc.includes('br') && entry.brotli && entry.brotli.length < entry.gzip.length) {
    res.setHeader('Content-Encoding', 'br');
    res.setHeader('Content-Length', String(entry.brotli.length));
    res.end(entry.brotli);
    return;
  }
  if (acceptEnc.includes('gzip') && entry.json.length > 1024) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', String(entry.gzip.length));
    res.end(entry.gzip);
    return;
  }
  res.setHeader('Content-Length', String(entry.json.length));
  res.end(entry.json);
}

// Bounded sliding-window rate limiter wrapper for public metric write routes
function allowMetricRequest(req: Request, _limitPerMin = 120): boolean {
  return metricLimiter.allow(req).allowed;
}

function getCookieOptions(req: Request, cookiePath = '/') {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https';
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    path: cookiePath,
  };
}

function isOriginAllowed(req: Request): boolean {
  return isAllowedRequestOrigin(
    req.headers.origin,
    req.headers.host,
    req.headers['x-forwarded-host'],
  );
}

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  partitioned: true,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  partitioned: true,
  path: '/auth/callback',
};

const ROLE_RANK: Record<AppRole, number> = {
  member: 0,
  moderator: 1,
  editor: 2,
  admin: 3,
};

interface DiscordUserResponse {
  id: string;
  username: string;
  global_name?: string | null;
  email?: string | null;
  avatar?: string | null;
}

interface DiscordMemberResponse {
  roles?: string[];
}

async function fetchDiscordProfileWithRoles(accessToken: string): Promise<DiscordUserProfile> {
  const userResp = await fetchWithResilience(
    `${DISCORD_API_BASE}/users/@me`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    },
    { timeoutMs: 6000, retries: 1, breaker: discordBreaker },
  );

  if (!userResp.ok) {
    throw new Error(`Discord user lookup failed (${userResp.status})`);
  }

  const user = (await userResp.json()) as DiscordUserResponse;
  const { settings: storedSettings } = getAdminData(false);
  const rawGuildId = (storedSettings?.guildId || process.env['DISCORD_GUILD_ID'] || '').trim();
  const guildId = /^\d{15,25}$/.test(rawGuildId) ? rawGuildId : null;
  const botToken = (process.env['DISCORD_BOT_TOKEN'] || '').trim() || null;

  let roleIds: string[] = [];
  let guildRoleSynced = false;

  if (guildId) {
    try {
      let memberResp = await fetchWithResilience(
        `${DISCORD_API_BASE}/users/@me/guilds/${encodeURIComponent(guildId)}/member`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        },
        { timeoutMs: 5000, retries: 0, breaker: discordBreaker },
      );

      if (!memberResp.ok && botToken) {
        memberResp = await fetchWithResilience(
          `${DISCORD_API_BASE}/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(user.id)}`,
          {
            headers: {
              Authorization: `Bot ${botToken}`,
              Accept: 'application/json',
            },
          },
          { timeoutMs: 5000, retries: 1, breaker: discordBreaker },
        );
      }

      if (memberResp.ok) {
        const memberData = (await memberResp.json()) as DiscordMemberResponse;
        roleIds = Array.isArray(memberData.roles)
          ? memberData.roles.filter((r): r is string => typeof r === 'string' && r.length <= 64)
          : [];
        guildRoleSynced = true;
      }
    } catch {
      guildRoleSynced = false;
    }
  }

  const profile: DiscordUserProfile = {
    id: String(user.id),
    username: String(user.username || 'discord_user').slice(0, 64),
    globalName: String(user.global_name || user.username || 'Discord User').slice(0, 80),
    email: null, // Privacy: do not store Discord emails unnecessarily
    avatarUrl: buildDiscordAvatarUrl(String(user.id), user.avatar),
    roleIds,
    mappedRole: mapDiscordRolesToAppRole(roleIds, {
      adminRoleId: storedSettings?.adminRoleId,
      editorRoleId: storedSettings?.editorRoleId,
      modRoleId: storedSettings?.modRoleId,
    }),
    guildId,
    guildRoleSynced,
    lastSyncedAt: new Date().toISOString(),
  };

  const resolved = recordDiscordUserAndResolveRole(profile);
  profile.mappedRole = resolved.effectiveRole;
  return profile;
}

interface DiscordMemberWithUserResponse {
  roles?: string[];
  user?: DiscordUserResponse;
}

interface VerifySessionResult {
  connected: boolean;
  user: DiscordUserProfile | null;
  status: 'verified' | 'cached' | 'transient' | 'revoked' | 'disabled' | 'missing';
}

const inFlightDiscordChecks = new Map<string, Promise<VerifySessionResult>>();

async function refreshDiscordAccessToken(
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken: string | null; tokenExpiresAt: number | null } | null> {
  const clientId = (process.env['DISCORD_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['DISCORD_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret || !refreshToken) return null;
  try {
    const resp = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) return null;
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      tokenExpiresAt:
        typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
          ? Date.now() + data.expires_in * 1000
          : null,
    };
  } catch {
    return null;
  }
}

async function performLiveDiscordVerification(
  sid: string,
  force: boolean,
): Promise<VerifySessionResult> {
  const session = getSession(sid);
  if (!session) return { connected: false, user: null, status: 'missing' };

  const userId = session.profile.id;
  const { settings: storedSettings } = getAdminData(false);
  const rawGuildId = (storedSettings?.guildId || process.env['DISCORD_GUILD_ID'] || '').trim();
  const guildId = /^\d{15,25}$/.test(rawGuildId) ? rawGuildId : null;
  const botToken = (process.env['DISCORD_BOT_TOKEN'] || '').trim() || null;

  let freshUser: DiscordUserResponse | null = null;
  let roleIds: string[] = session.profile.roleIds || [];
  let guildRoleSynced = session.profile.guildRoleSynced;
  let leftGuild = false;
  let verifiedWithDiscord = false;
  let revoked = false;
  let botHandledGuild = false;

  // Path 1: Verify directly with Discord Bot API (works continuously even if user OAuth token expired)
  if (botToken && guildId && /^\d{15,25}$/.test(userId)) {
    try {
      const botResp = await fetch(
        `${DISCORD_API_BASE}/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`,
        {
          headers: { Authorization: `Bot ${botToken}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(6000),
        },
      );
      if (botResp.ok) {
        const memberData = (await botResp.json()) as DiscordMemberWithUserResponse;
        roleIds = Array.isArray(memberData.roles)
          ? memberData.roles.filter((r): r is string => typeof r === 'string' && r.length <= 64)
          : [];
        if (memberData.user && memberData.user.id) {
          freshUser = memberData.user;
        }
        guildRoleSynced = true;
        leftGuild = false;
        verifiedWithDiscord = true;
        botHandledGuild = true;
      } else if (botResp.status === 404) {
        // User definitively left or was removed from the Discord server
        roleIds = [];
        guildRoleSynced = false;
        leftGuild = true;
        verifiedWithDiscord = true;
        botHandledGuild = true;
      } else if (botResp.status === 429 || botResp.status >= 500) {
        // Transient Discord outage/rate-limit: keep session alive safely
        return { connected: true, user: session.profile, status: 'transient' };
      }
      // 401/403 on bot token falls through to Path 2 (user OAuth token)
    } catch {
      if (!session.accessToken) {
        return { connected: true, user: session.profile, status: 'transient' };
      }
    }
  }

  // Path 2: Verify via user OAuth token (refreshing automatically when expired) if Bot path did not complete
  if (!botHandledGuild) {
    let activeAccessToken = session.accessToken;
    const isNearExpiry =
      Boolean(session.tokenExpiresAt) && Date.now() >= (session.tokenExpiresAt || 0) - 120_000;

    if ((!activeAccessToken || isNearExpiry) && session.refreshToken) {
      const refreshed = await refreshDiscordAccessToken(session.refreshToken);
      if (refreshed) {
        activeAccessToken = refreshed.accessToken;
        updateSessionTokens(
          sid,
          refreshed.accessToken,
          refreshed.refreshToken,
          refreshed.tokenExpiresAt,
        );
      }
    }

    if (activeAccessToken) {
      const queryUser = async (token: string) =>
        fetch(`${DISCORD_API_BASE}/users/@me`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(6000),
        });

      try {
        let userResp = await queryUser(activeAccessToken);
        if (userResp.status === 401 && session.refreshToken) {
          const refreshed = await refreshDiscordAccessToken(session.refreshToken);
          if (refreshed) {
            activeAccessToken = refreshed.accessToken;
            updateSessionTokens(
              sid,
              refreshed.accessToken,
              refreshed.refreshToken,
              refreshed.tokenExpiresAt,
            );
            userResp = await queryUser(activeAccessToken);
          }
        }

        if (userResp.ok) {
          freshUser = (await userResp.json()) as DiscordUserResponse;
          verifiedWithDiscord = true;
          if (guildId) {
            const memberResp = await fetch(
              `${DISCORD_API_BASE}/users/@me/guilds/${encodeURIComponent(guildId)}/member`,
              {
                headers: { Authorization: `Bearer ${activeAccessToken}`, Accept: 'application/json' },
                signal: AbortSignal.timeout(6000),
              },
            );
            if (memberResp.ok) {
              const memberData = (await memberResp.json()) as DiscordMemberResponse;
              roleIds = Array.isArray(memberData.roles)
                ? memberData.roles.filter(
                    (r): r is string => typeof r === 'string' && r.length <= 64,
                  )
                : [];
              guildRoleSynced = true;
              leftGuild = false;
            } else if (memberResp.status === 404) {
              roleIds = [];
              guildRoleSynced = false;
              leftGuild = true;
            }
          }
        } else if (userResp.status === 401) {
          revoked = true;
        } else if (userResp.status === 429 || userResp.status >= 500) {
          return { connected: true, user: session.profile, status: 'transient' };
        }
      } catch {
        return { connected: true, user: session.profile, status: 'transient' };
      }
    } else if (force) {
      revoked = true;
    }
  }

  if (revoked) {
    deleteSession(sid);
    return { connected: false, user: null, status: 'revoked' };
  }

  if (!verifiedWithDiscord) {
    return { connected: true, user: session.profile, status: 'transient' };
  }

  const nextProfile: DiscordUserProfile = {
    id: userId,
    username: freshUser ? String(freshUser.username || session.profile.username).slice(0, 64) : session.profile.username,
    globalName: freshUser
      ? String(freshUser.global_name || freshUser.username || session.profile.globalName).slice(0, 80)
      : session.profile.globalName,
    email: null,
    avatarUrl: freshUser
      ? buildDiscordAvatarUrl(userId, freshUser.avatar)
      : session.profile.avatarUrl,
    roleIds,
    mappedRole: mapDiscordRolesToAppRole(roleIds, {
      adminRoleId: storedSettings?.adminRoleId,
      editorRoleId: storedSettings?.editorRoleId,
      modRoleId: storedSettings?.modRoleId,
    }),
    guildId,
    guildRoleSynced,
    lastSyncedAt: new Date().toISOString(),
  };

  const resolved = recordDiscordUserAndResolveRole(nextProfile, { leftGuild });
  if (!resolved.isActive) {
    deleteSession(sid);
    return { connected: false, user: null, status: 'disabled' };
  }

  nextProfile.mappedRole = resolved.effectiveRole;
  updateSessionProfile(sid, nextProfile, true);
  return { connected: true, user: nextProfile, status: 'verified' };
}

async function verifySessionWithDiscord(
  sid: string | undefined,
  opts?: { force?: boolean; minIntervalMs?: number },
): Promise<VerifySessionResult> {
  const session = getSession(sid);
  if (!sid || !session) {
    return { connected: false, user: null, status: 'missing' };
  }

  const force = Boolean(opts?.force);
  const minIntervalMs = opts?.minIntervalMs ?? 5_000;
  const ageMs = Date.now() - (session.lastDiscordCheckMs || 0);

  if (!force && session.lastDiscordCheckMs > 0 && ageMs < minIntervalMs) {
    const { role, isActive } = getEffectiveUserRole(session.profile.id, session.profile.mappedRole);
    if (!isActive) {
      deleteSession(sid);
      return { connected: false, user: null, status: 'disabled' };
    }
    session.profile.mappedRole = role;
    touchSessionExpiry(sid);
    return { connected: true, user: session.profile, status: 'cached' };
  }

  const inflightKey = session.profile.id;
  const existingPromise = inFlightDiscordChecks.get(inflightKey);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = performLiveDiscordVerification(sid, force).finally(() => {
    inFlightDiscordChecks.delete(inflightKey);
  });
  inFlightDiscordChecks.set(inflightKey, promise);
  return promise;
}

function requireDiscordRole(
  req: Request,
  res: Response,
  minRole: AppRole,
  requireOrigin = false,
): { sid: string; profile: DiscordUserProfile; role: AppRole } | null {
  if (requireOrigin && !isOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return null;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!sid || !session) {
    res.status(401).json({ error: 'Please sign in with Discord first.' });
    return null;
  }
  const { role, isActive } = getEffectiveUserRole(session.profile.id, session.profile.mappedRole);
  if (!isActive) {
    res.status(403).json({ error: 'Account is disabled.' });
    return null;
  }
  session.profile.mappedRole = role;
  if (ROLE_RANK[role] < ROLE_RANK[minRole]) {
    res.status(403).json({ error: 'Insufficient Discord role permissions.' });
    return null;
  }
  return { sid, profile: session.profile, role };
}

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const objectsReady = Boolean(cachedObjectsState);
  const publicReady = Boolean(cachedPublicHttpEntry);
  res.json({
    ok: true,
    status: objectsReady && publicReady ? 'ready' : 'warming',
    uptimeSec: Math.round(process.uptime()),
  });
});

// ================= DISCORD OAUTH2 =================
app.get('/api/auth/config', (_req, res) => {
  const { settings: storedSettings } = getAdminData(false);
  const discordConfigured = Boolean(
    (process.env['DISCORD_CLIENT_ID'] || '').trim() &&
      (process.env['DISCORD_CLIENT_SECRET'] || '').trim(),
  );
  const guildRoleSyncEnabled = Boolean(
    (storedSettings?.guildId || process.env['DISCORD_GUILD_ID'] || '').trim(),
  );
  res.json({
    discordConfigured,
    guildRoleSyncEnabled,
    callbackUrl: getRedirectUri('/auth/callback'),
  });
});

app.get('/api/auth/url', (req, res) => {
  const gate = authUrlLimiter.allow(req);
  if (!gate.allowed) {
    res.setHeader('Retry-After', String(gate.retryAfterSec));
    res.status(429).json({ error: 'Too many sign-in attempts. Please wait a moment.' });
    return;
  }
  const clientId = (process.env['DISCORD_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['DISCORD_CLIENT_SECRET'] || '').trim();

  if (!clientId || !clientSecret) {
    res.status(500).json({
      error: 'DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET must be configured in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const { settings: storedSettings } = getAdminData(false);
  const hasGuild = Boolean(
    (storedSettings?.guildId || process.env['DISCORD_GUILD_ID'] || '').trim(),
  );
  const scope = hasGuild ? 'identify guilds.members.read' : 'identify';

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope,
    state,
    prompt: 'consent',
  });

  res.json({ url: `${DISCORD_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
    return;
  }

  try {
    const clientId = (process.env['DISCORD_CLIENT_ID'] || '').trim();
    const clientSecret = (process.env['DISCORD_CLIENT_SECRET'] || '').trim();
    if (!clientId || !clientSecret) {
      throw new Error('Discord OAuth credentials are missing');
    }

    const tokenResp = await fetchWithResilience(
      DISCORD_TOKEN_URL,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      },
      { timeoutMs: 7000, retries: 0, breaker: discordBreaker },
    );

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const profile = await fetchDiscordProfileWithRoles(tokenData.access_token);
    if (ROLE_RANK[profile.mappedRole] < ROLE_RANK['moderator']) {
      res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req, '/'));
      res
        .status(403)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'أنت غير مسؤول أو إداري — تسجيل الدخول مخصص للمسؤولين فقط.',
            {
              title: 'أنت غير مسؤول أو إداري',
              message:
                'تسجيل الدخول مخصص للمسؤولين والإداريين فقط. يمكنك تصفح الرئيسية والأقسام والمدونة بالكامل بدون تسجيل دخول. / You are not an admin or staff member. Sign-in is restricted to admins only.',
              returnHref: '/?auth_error=not_staff',
              errorCode: 'not_staff',
            },
          ),
        );
      return;
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    const tokenExpiresAt =
      typeof tokenData.expires_in === 'number' && Number.isFinite(tokenData.expires_in)
        ? Date.now() + tokenData.expires_in * 1000
        : null;
    saveSession(sessionId, tokenData.access_token, profile, {
      refreshToken: tokenData.refresh_token || null,
      tokenExpiresAt,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...getCookieOptions(req, '/'),
      maxAge: SESSION_TTL_MS,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Discord OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Discord authentication failed'));
  }
});

app.get('/api/auth/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!sid || !getSession(sid)) {
    res.json({ connected: false, user: null });
    return;
  }

  // Always verify membership & role live against Discord on page open / refresh
  // (5s cooldown + single-flight deduplication prevents burst spam on multi-tab reload)
  const check = await verifySessionWithDiscord(sid, { minIntervalMs: 5_000 });
  if (!check.connected || !check.user) {
    res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req, '/'));
    res.json({ connected: false, user: null, reason: check.status });
    return;
  }

  // Sign-in is strictly for admins/staff only
  if (ROLE_RANK[check.user.mappedRole] < ROLE_RANK['moderator']) {
    deleteSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req, '/'));
    res.json({
      connected: false,
      user: null,
      reason: 'not_staff',
      error: 'أنت غير مسؤول أو إداري — تسجيل الدخول مخصص للمسؤولين فقط.',
    });
    return;
  }

  // Sliding 30-day session cookie so active staff stay signed in across visits
  res.cookie(SESSION_COOKIE_NAME, sid, {
    ...getCookieOptions(req, '/'),
    maxAge: SESSION_TTL_MS,
  });
  res.json({ connected: true, user: check.user, verifiedLive: check.status === 'verified' });
});

app.post('/api/auth/refresh', async (req, res) => {
  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!sid || !getSession(sid)) {
    res.status(401).json({ error: 'Not signed in with Discord' });
    return;
  }
  const check = await verifySessionWithDiscord(sid, { force: true, minIntervalMs: 0 });
  if (!check.connected || !check.user) {
    res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req, '/'));
    res.status(401).json({ error: 'Discord session expired. Please sign in again.' });
    return;
  }
  if (ROLE_RANK[check.user.mappedRole] < ROLE_RANK['moderator']) {
    deleteSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req, '/'));
    res.status(403).json({ error: 'أنت غير مسؤول أو إداري — تسجيل الدخول مخصص للمسؤولين فقط.' });
    return;
  }
  res.cookie(SESSION_COOKIE_NAME, sid, {
    ...getCookieOptions(req, '/'),
    maxAge: SESSION_TTL_MS,
  });
  res.json({ connected: true, user: check.user });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions(req, '/'));
  res.json({ ok: true });
});

// ================= PORTAL DATA API =================
let cachedPublicHttpEntry: { version: number; entry: CompressedJsonEntry } | null = null;

app.get('/api/portal/public', (req, res) => {
  const version = getDataVersion();
  if (!cachedPublicHttpEntry || cachedPublicHttpEntry.version !== version) {
    const payload = getPublicData();
    cachedPublicHttpEntry = {
      version,
      entry: buildCompressedEntry(payload, `pub-v${version}`),
    };
  }
  sendCompressedEntry(
    req,
    res,
    cachedPublicHttpEntry.entry,
    'public, max-age=30, stale-while-revalidate=300',
  );
});

interface RawObjectModel {
  id: number;
  name: string;
  category: string;
  txd?: string;
  tags?: string[];
}

interface IndexedObjectModel extends RawObjectModel {
  idStr: string;
  nameLower: string;
  searchText: string;
}

interface RawObjectsCatalogFile {
  version: string;
  thumbnailBase: string;
  sourceBase: string;
  categories: { id: string; labelAr: string; labelEn: string; count: number }[];
  total: number;
  models: RawObjectModel[];
}

interface ObjectsCatalogCache {
  mtimeMs: number;
  data: RawObjectsCatalogFile;
  catMap: Map<string, { labelAr: string; labelEn: string }>;
  allIndexed: IndexedObjectModel[];
  byCategory: Map<string, IndexedObjectModel[]>;
  responseCache: Map<string, CompressedJsonEntry>;
  baseTimestamp: number;
}

const OBJECTS_LRU_MAX = 150;
let cachedObjectsState: ObjectsCatalogCache | null = null;

function loadObjectsCatalog(): ObjectsCatalogCache | null {
  const filePath = path.resolve('data/objects-catalog.json');
  try {
    const stat = fs.statSync(filePath);
    if (cachedObjectsState && cachedObjectsState.mtimeMs === stat.mtimeMs) {
      return cachedObjectsState;
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RawObjectsCatalogFile;
    const catMap = new Map(
      (parsed.categories || []).map((c) => [c.id, { labelAr: c.labelAr, labelEn: c.labelEn }]),
    );
    const byCategory = new Map<string, IndexedObjectModel[]>();
    const allIndexed: IndexedObjectModel[] = new Array(parsed.models.length);

    for (let i = 0; i < parsed.models.length; i++) {
      const m = parsed.models[i];
      const nameLower = (m.name || '').toLowerCase();
      const idStr = String(m.id);
      const catMeta = catMap.get(m.category);
      const searchText = normalizeSearchText(
        [
          idStr,
          nameLower,
          (m.tags || []).join(' '),
          catMeta?.labelAr || '',
          catMeta?.labelEn || '',
        ].join(' '),
      );
      const indexed: IndexedObjectModel = {
        ...m,
        idStr,
        nameLower,
        searchText,
      };
      allIndexed[i] = indexed;
      let list = byCategory.get(m.category);
      if (!list) {
        list = [];
        byCategory.set(m.category, list);
      }
      list.push(indexed);
    }

    cachedObjectsState = {
      mtimeMs: stat.mtimeMs,
      data: parsed,
      catMap,
      allIndexed,
      byCategory,
      responseCache: new Map(),
      baseTimestamp: Math.floor(stat.mtimeMs),
    };
    return cachedObjectsState;
  } catch {
    return null;
  }
}

app.get('/api/portal/objects', (req, res) => {
  const gate = objectsSearchLimiter.allow(req);
  if (!gate.allowed) {
    res.setHeader('Retry-After', String(gate.retryAfterSec));
    res.status(429).json({ error: 'Too many catalog requests. Please slow down.' });
    return;
  }
  const state = loadObjectsCatalog();
  if (!state) {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      items: [],
      total: 0,
      filteredTotal: 0,
      page: 1,
      limit: 48,
      totalPages: 0,
      categories: [],
    });
    return;
  }

  const category = String(req.query['category'] || 'all').trim().toLowerCase();
  const qRaw = String(req.query['q'] || '').trim().toLowerCase().slice(0, 80);
  const page = Math.max(1, Math.floor(Number(req.query['page']) || 1));
  const limit = Math.max(1, Math.min(120, Math.floor(Number(req.query['limit']) || 48)));

  const cacheKey = `${category}|${qRaw}|${page}|${limit}`;
  const existingEntry = state.responseCache.get(cacheKey);
  if (existingEntry) {
    // Refresh LRU order
    state.responseCache.delete(cacheKey);
    state.responseCache.set(cacheKey, existingEntry);
    sendCompressedEntry(req, res, existingEntry, 'public, max-age=300, stale-while-revalidate=3600');
    return;
  }

  let matches =
    category && category !== 'all'
      ? state.byCategory.get(category) || []
      : state.allIndexed;

  if (qRaw) {
    const isNumeric = /^\d+$/.test(qRaw);
    const tokenGroups = isNumeric ? [] : tokenizeSearchGroups(qRaw);
    const scored: Array<{ m: IndexedObjectModel; score: number }> = [];
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      if (isNumeric) {
        if (m.idStr.includes(qRaw)) {
          const exact = m.idStr === qRaw ? 2 : m.idStr.startsWith(qRaw) ? 1 : 0;
          scored.push({ m, score: exact });
        }
        continue;
      }
      const txdLower = (m.txd || '').toLowerCase();
      if (matchesTokenGroups(m.searchText, tokenGroups) || txdLower === qRaw || (qRaw.length >= 4 && txdLower.includes(qRaw))) {
        let score = 0;
        for (let g = 0; g < tokenGroups.length; g++) {
          const alts = tokenGroups[g];
          let groupScore = 0;
          for (let j = 0; j < alts.length; j++) {
            const term = alts[j];
            if (term.length < 2) continue;
            if (m.nameLower === term) {
              groupScore = 500;
              break;
            }
            if (m.nameLower.includes(term) && groupScore < 250) {
              groupScore = 250;
            } else if (txdLower.includes(term) && groupScore < 100) {
              groupScore = 100;
            }
          }
          score += groupScore;
        }
        scored.push({ m, score });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.m.id - b.m.id);
    matches = scored.map((entry) => entry.m);
  }

  const filteredTotal = matches.length;
  const totalPages = Math.max(1, Math.ceil(filteredTotal / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const slice = matches.slice(start, start + limit);
  const catalog = state.data;

  const items = slice.map((m) => {
    const catMeta = state.catMap.get(m.category);
    return {
      id: `obj-${m.id}`,
      category: 'objects',
      subType: 'building',
      titleAr: m.name || `Object ${m.id}`,
      titleEn: m.name || `Object ${m.id}`,
      summaryAr: '',
      summaryEn: '',
      contentText: '',
      commandSyntax: '',
      shortcuts: [catMeta?.labelAr || m.category, catMeta?.labelEn || m.category, m.name].filter(
        Boolean,
      ),
      codeSnippet: '',
      itemCodeId: m.idStr,
      externalUrl: `${catalog.sourceBase}${m.id}`,
      previewImageUrl: `${catalog.thumbnailBase}/${m.id}.png?v=${catalog.version}`,
      tags: m.tags || [],
      searchPriority: 70,
      isPublished: true,
      viewsCount: 0,
      downloadsCount: 0,
      authorName: 'gtastuff.com',
      authorDiscordId: 'system',
      createdAtMs: state.baseTimestamp,
      updatedAtMs: state.baseTimestamp,
    };
  });

  const payload = {
    items,
    total: catalog.total,
    filteredTotal,
    page: safePage,
    limit,
    totalPages,
    categories: catalog.categories,
  };
  const entry = buildCompressedEntry(
    payload,
    `obj-${state.baseTimestamp}-${crypto.createHash('sha1').update(cacheKey).digest('hex').slice(0, 10)}`,
  );
  if (state.responseCache.size >= OBJECTS_LRU_MAX) {
    const oldestKey = state.responseCache.keys().next().value;
    if (oldestKey !== undefined) state.responseCache.delete(oldestKey);
  }
  state.responseCache.set(cacheKey, entry);
  sendCompressedEntry(req, res, entry, 'public, max-age=60');
});

app.post('/api/portal/items/:id/view', (req, res) => {
  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  if (!allowMetricRequest(req, 120)) {
    res.status(429).json({ error: 'Too many requests' });
    return;
  }
  incrementItemMetric(String(req.params.id || ''), 'view');
  res.json({ ok: true });
});

app.post('/api/portal/items/:id/download', (req, res) => {
  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  if (!allowMetricRequest(req, 120)) {
    res.status(429).json({ error: 'Too many requests' });
    return;
  }
  incrementItemMetric(String(req.params.id || ''), 'download');
  res.json({ ok: true });
});

app.get('/api/portal/items/:id/download-image', async (req, res) => {
  const id = String(req.params.id || '').trim();
  const item = getPublicItemById(id);
  if (!item || !item.previewImageUrl) {
    res.status(404).json({ error: 'Image not found' });
    return;
  }
  const safeBaseName =
    String(item.itemCodeId || item.id)
      .replace(/[^a-zA-Z0-9_-]+/g, '')
      .slice(0, 32) || 'skin';

  // Local bundled asset path check (accepts both /assets/... and ./assets/...)
  const normalizedPreview = item.previewImageUrl.trim().replace(/^\.\//, '/');
  const localMatch = /^\/(src\/assets\/images|assets\/interiors|assets\/vehicles|assets\/skins|assets\/maps|assets\/mods|assets\/blog)\/([a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp))$/.exec(
    normalizedPreview,
  );
  if (localMatch) {
    const baseDir =
      localMatch[1] === 'src/assets/images'
        ? path.resolve('src/assets/images')
        : path.resolve('public', localMatch[1]);
    const fullPath = path.resolve(baseDir, localMatch[2]);
    if (!fullPath.startsWith(baseDir + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Image file not found' });
      return;
    }
    const ext = path.extname(fullPath).slice(1).toLowerCase() || 'jpg';
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    incrementItemMetric(item.id, 'download');
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="item-${safeBaseName}.${ext}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(fullPath).pipe(res);
    return;
  }

  // External http/https image proxy (rate-limited, concurrency-capped, private-IP blocked, streamed)
  const gate = imageProxyLimiter.allow(req);
  if (!gate.allowed) {
    res.setHeader('Retry-After', String(gate.retryAfterSec));
    res.status(429).json({ error: 'Too many image downloads. Please wait a moment.' });
    return;
  }
  if (!imageProxyConcurrency.acquire()) {
    res.setHeader('Retry-After', '2');
    res.status(503).json({ error: 'Image proxy busy. Please retry shortly.' });
    return;
  }

  try {
    let currentUrl = item.previewImageUrl;
    let upstream: globalThis.Response | null = null;
    for (let hop = 0; hop < 3; hop++) {
      const safeParsed = await validatePublicRemoteUrl(currentUrl);
      if (!safeParsed) {
        res.status(400).json({ error: 'Image URL is not allowed' });
        return;
      }
      const attemptResp = await fetchWithResilience(
        safeParsed.toString(),
        { redirect: 'manual' },
        { timeoutMs: 8000, retries: 0, breaker: imageProxyBreaker },
      );
      if (attemptResp.status >= 300 && attemptResp.status < 400) {
        const nextLoc = attemptResp.headers.get('location');
        if (!nextLoc) {
          res.status(502).json({ error: 'Invalid redirect from image host' });
          return;
        }
        currentUrl = new URL(nextLoc, safeParsed).toString();
        continue;
      }
      upstream = attemptResp;
      break;
    }

    if (!upstream || !upstream.ok) {
      res.status(502).json({ error: 'Could not fetch remote image' });
      return;
    }
    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      res.status(400).json({ error: 'Target URL is not an image' });
      return;
    }
    const maxBytes = 8 * 1024 * 1024;
    const lenHeader = Number(upstream.headers.get('content-length') || 0);
    if (lenHeader > maxBytes) {
      res.status(413).json({ error: 'Image is too large' });
      return;
    }

    const reader = upstream.body?.getReader();
    if (!reader) {
      res.status(502).json({ error: 'Empty image stream' });
      return;
    }
    const ext = contentType.includes('png')
      ? 'png'
      : contentType.includes('webp')
        ? 'webp'
        : contentType.includes('gif')
          ? 'gif'
          : 'jpg';
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          res.status(413).json({ error: 'Image is too large' });
          return;
        }
        chunks.push(value);
      }
    }
    const buf = Buffer.concat(chunks, totalBytes);
    incrementItemMetric(item.id, 'download');
    res.setHeader('Content-Type', contentType.split(';')[0]);
    res.setHeader('Content-Disposition', `attachment; filename="skin-${safeBaseName}.${ext}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  } catch {
    res.status(502).json({ error: 'Image download failed' });
  } finally {
    imageProxyConcurrency.release();
  }
});

interface ServerStatusPayload {
  status: 'online' | 'offline' | 'unconfigured';
  source: 'bot' | 'invite' | 'none';
  serverName: string | null;
  serverIconUrl: string | null;
  totalMembers: number | null;
  onlineMembers: number | null;
  offlineMembers: number | null;
  totalBots: number | null;
  onlineBots: number | null;
  offlineBots: number | null;
  botsStatus: BotsPresenceStatus;
  checkedAtMs: number;
  message?: string;
}

const SERVER_STATUS_CACHE_TTL_MS = 30_000;
let cachedServerStatus: ServerStatusPayload | null = null;

function extractDiscordInviteCode(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);
    let candidate = '';
    if (host === 'discord.gg' || host === 'www.discord.gg') {
      candidate = parts[0] || '';
    } else if (
      host === 'discord.com' ||
      host === 'www.discord.com' ||
      host === 'discordapp.com' ||
      host === 'www.discordapp.com'
    ) {
      if (parts[0] === 'invite' && parts[1]) candidate = parts[1];
    }
    return /^[a-zA-Z0-9-]{2,32}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function buildGuildIconUrl(guildId: unknown, iconHash: unknown): string | null {
  if (typeof guildId !== 'string' || typeof iconHash !== 'string') return null;
  if (!/^\d{15,25}$/.test(guildId) || !/^[a-zA-Z0-9_]+$/.test(iconHash)) return null;
  return `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.png?size=128`;
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) return { ok: false, status: resp.status, data: null };
    const data = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: true, status: resp.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveDiscordServerStatus(forceRefresh: boolean): Promise<ServerStatusPayload> {
  const now = Date.now();
  if (!forceRefresh && cachedServerStatus && now - cachedServerStatus.checkedAtMs < SERVER_STATUS_CACHE_TTL_MS) {
    return cachedServerStatus;
  }

  const { settings } = getAdminData(false);
  const envGuildId = (process.env['DISCORD_GUILD_ID'] || '').trim();
  const rawGuildId = (settings?.guildId || envGuildId).trim();
  const guildId = /^\d{15,25}$/.test(rawGuildId) ? rawGuildId : '';
  const botToken = (process.env['DISCORD_BOT_TOKEN'] || '').trim();
  const inviteCode = extractDiscordInviteCode(settings?.guildInviteUrl || '');
  const fallbackName = settings?.serverNameAr || settings?.serverNameEn || null;

  let result: ServerStatusPayload | null = null;
  let lastError: string | undefined;

  if (botToken && guildId) {
    const [res, botCounts] = await Promise.all([
      fetchJsonWithTimeout(
        `${DISCORD_API_BASE}/guilds/${encodeURIComponent(guildId)}?with_counts=true`,
        { Authorization: `Bot ${botToken}` },
      ),
      getDiscordBotPresenceCounts(botToken, guildId, forceRefresh),
    ]);
    if (res.ok && res.data) {
      const total =
        typeof res.data['approximate_member_count'] === 'number' &&
        Number.isFinite(res.data['approximate_member_count'])
          ? Math.max(0, Math.round(res.data['approximate_member_count']))
          : null;
      const online =
        typeof res.data['approximate_presence_count'] === 'number' &&
        Number.isFinite(res.data['approximate_presence_count'])
          ? Math.max(0, Math.round(res.data['approximate_presence_count']))
          : null;
      result = {
        status: 'online',
        source: 'bot',
        serverName: typeof res.data['name'] === 'string' ? res.data['name'] : fallbackName,
        serverIconUrl: buildGuildIconUrl(res.data['id'] ?? guildId, res.data['icon']),
        totalMembers: total,
        onlineMembers: online,
        offlineMembers: total !== null && online !== null ? Math.max(0, total - online) : null,
        totalBots: botCounts.totalBots,
        onlineBots: botCounts.onlineBots,
        offlineBots: botCounts.offlineBots,
        botsStatus: botCounts.botsStatus,
        checkedAtMs: now,
      };
    } else {
      lastError = res.status ? `Discord API returned ${res.status}` : 'Unable to reach Discord API';
    }
  }

  if (!result && inviteCode) {
    const res = await fetchJsonWithTimeout(
      `${DISCORD_API_BASE}/invites/${encodeURIComponent(inviteCode)}?with_counts=true`,
      {},
    );
    if (res.ok && res.data) {
      const guild = (res.data['guild'] || null) as Record<string, unknown> | null;
      const total =
        typeof res.data['approximate_member_count'] === 'number' &&
        Number.isFinite(res.data['approximate_member_count'])
          ? Math.max(0, Math.round(res.data['approximate_member_count']))
          : null;
      const online =
        typeof res.data['approximate_presence_count'] === 'number' &&
        Number.isFinite(res.data['approximate_presence_count'])
          ? Math.max(0, Math.round(res.data['approximate_presence_count']))
          : null;
      result = {
        status: 'online',
        source: 'invite',
        serverName: guild && typeof guild['name'] === 'string' ? guild['name'] : fallbackName,
        serverIconUrl: guild ? buildGuildIconUrl(guild['id'], guild['icon']) : null,
        totalMembers: total,
        onlineMembers: online,
        offlineMembers: total !== null && online !== null ? Math.max(0, total - online) : null,
        totalBots: null,
        onlineBots: null,
        offlineBots: null,
        botsStatus: 'needs_bot',
        checkedAtMs: now,
      };
    } else {
      lastError = res.status ? `Discord invite API returned ${res.status}` : 'Unable to reach Discord API';
    }
  }

  if (!result) {
    if ((botToken && guildId) || inviteCode) {
      result = {
        status: 'offline',
        source: botToken && guildId ? 'bot' : 'invite',
        serverName: fallbackName,
        serverIconUrl: null,
        totalMembers: null,
        onlineMembers: null,
        offlineMembers: null,
        totalBots: null,
        onlineBots: null,
        offlineBots: null,
        botsStatus: botToken && guildId ? 'unavailable' : 'needs_bot',
        checkedAtMs: now,
        message: lastError || 'Server unreachable',
      };
    } else {
      result = {
        status: 'unconfigured',
        source: 'none',
        serverName: fallbackName,
        serverIconUrl: null,
        totalMembers: null,
        onlineMembers: null,
        offlineMembers: null,
        totalBots: null,
        onlineBots: null,
        offlineBots: null,
        botsStatus: 'needs_bot',
        checkedAtMs: now,
        message: 'Add a Discord invite link or configure Bot Token + Guild ID.',
      };
    }
  }

  cachedServerStatus = result;
  return result;
}

// Periodically re-verify Discord role/membership on protected admin, blog, and mutation requests
// so removed admins lose access immediately even without refreshing the page.
const PROTECTED_CHECK_PREFIXES = [
  '/api/portal/admin',
  '/api/portal/sections',
  '/api/portal/pages',
  '/api/portal/site-content',
  '/api/portal/users',
  '/api/portal/settings',
  '/api/blog/manage',
  '/api/blog/access',
];

const READ_ONLY_BLOG_PREFIXES = [
  '/api/blog/access',
];

app.use(async (req, res, next) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!sid) {
    next();
    return;
  }
  const reqPath = req.path;
  const isProtectedPrefix = PROTECTED_CHECK_PREFIXES.some((prefix) => reqPath.startsWith(prefix));
  const isItemWrite =
    reqPath.startsWith('/api/portal/items') &&
    req.method !== 'GET' &&
    !reqPath.endsWith('/view') &&
    !reqPath.endsWith('/download');

  if (!isProtectedPrefix && !isItemWrite) {
    next();
    return;
  }

  // Read-only blog views stay gated by active session + local role status immediately,
  // and revalidate with Discord in the background instead of stalling navigation for 400-1500ms.
  const isReadOnlyBlog =
    !isItemWrite && READ_ONLY_BLOG_PREFIXES.some((prefix) => reqPath.startsWith(prefix));
  if (isReadOnlyBlog) {
    const session = getSession(sid);
    if (session) {
      const ageMs = Date.now() - (session.lastDiscordCheckMs || 0);
      if (ageMs >= 2 * 60_000) {
        void verifySessionWithDiscord(sid, { minIntervalMs: 2 * 60_000 }).catch(() => undefined);
      }
      next();
      return;
    }
  }

  const check = await verifySessionWithDiscord(sid, { minIntervalMs: 30_000 });
  if (!check.connected) {
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  }
  next();
});

app.get('/api/portal/admin/overview', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'moderator', false);
  if (!ctx) return;
  const entry = buildCompressedEntry(
    getAdminData(ctx.role === 'admin'),
    `adm-${ctx.role}-${getDataVersion()}`,
  );
  sendCompressedEntry(req, res, entry, 'private, no-store, no-cache, must-revalidate');
});

app.get('/api/portal/admin/metrics', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', false);
  if (!ctx) return;
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    ...runtimeMetrics.snapshot(),
    rateLimiters: {
      objectsSearch: objectsSearchLimiter.size(),
      authUrl: authUrlLimiter.size(),
      imageProxy: imageProxyLimiter.size(),
      metrics: metricLimiter.size(),
    },
    imageProxyActive: imageProxyConcurrency.active(),
    breakers: [discordBreaker.snapshot(), imageProxyBreaker.snapshot()],
    caches: {
      publicPortalReady: Boolean(cachedPublicHttpEntry),
      publicBlogReady: Boolean(cachedPublicBlogCompressed),
      objectsCachedQueries: cachedObjectsState?.responseCache.size || 0,
    },
  });
});

app.get('/api/portal/admin/server-status', async (req, res) => {
  const ctx = requireDiscordRole(req, res, 'moderator', false);
  if (!ctx) return;
  const forceRefresh = req.query['refresh'] === '1';
  const payload = await resolveDiscordServerStatus(forceRefresh);
  res.setHeader('Cache-Control', 'no-store');
  res.json(payload);
});

app.get('/api/portal/admin/discord-diagnostics', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', false);
  if (!ctx) return;
  const { settings: storedSettings } = getAdminData(false);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    clientIdSet: Boolean((process.env['DISCORD_CLIENT_ID'] || '').trim()),
    clientSecretSet: Boolean((process.env['DISCORD_CLIENT_SECRET'] || '').trim()),
    botTokenSet: Boolean((process.env['DISCORD_BOT_TOKEN'] || '').trim()),
    guildIdSet: Boolean((storedSettings?.guildId || process.env['DISCORD_GUILD_ID'] || '').trim()),
    adminRoleIdSet: Boolean(
      (storedSettings?.adminRoleId || process.env['DISCORD_ADMIN_ROLE_ID'] || '').trim(),
    ),
    editorRoleIdSet: Boolean(
      (storedSettings?.editorRoleId || process.env['DISCORD_EDITOR_ROLE_ID'] || '').trim(),
    ),
    modRoleIdSet: Boolean(
      (storedSettings?.modRoleId || process.env['DISCORD_MOD_ROLE_ID'] || '').trim(),
    ),
    adminUserIdsSet: Boolean((process.env['DISCORD_ADMIN_USER_IDS'] || '').trim()),
  });
});

app.post('/api/portal/admin/sync-all-roles', async (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;

  cachedServerStatus = null;

  const { settings: storedSettings, users } = getAdminData(true);
  const rawGuildId = (storedSettings?.guildId || process.env['DISCORD_GUILD_ID'] || '').trim();
  const guildId = /^\d{15,25}$/.test(rawGuildId) ? rawGuildId : '';
  const botToken = (process.env['DISCORD_BOT_TOKEN'] || '').trim();
  const botConfigured = Boolean(botToken);
  const guildIdConfigured = Boolean(guildId);

  if (!botConfigured || !guildIdConfigured) {
    res.json({
      checkedCount: 0,
      updatedCount: 0,
      skippedCount: users.length,
      botConfigured,
      guildIdConfigured,
      syncedAtMs: Date.now(),
    });
    return;
  }

  const targets = users.slice(0, 100);
  let checkedCount = 0;
  let updatedCount = 0;
  let skippedCount = Math.max(0, users.length - targets.length);
  const nowIso = new Date().toISOString();
  const batchSize = 5;

  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (entry) => {
        if (!/^\d{15,25}$/.test(entry.discordId)) {
          skippedCount += 1;
          return;
        }
        const memberRes = await fetchJsonWithTimeout(
          `${DISCORD_API_BASE}/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(entry.discordId)}`,
          { Authorization: `Bot ${botToken}`, Accept: 'application/json' },
        );
        if (!memberRes.ok || !memberRes.data) {
          skippedCount += 1;
          return;
        }
        checkedCount += 1;
        const memberRoles = Array.isArray(memberRes.data['roles'])
          ? (memberRes.data['roles'] as unknown[]).filter(
              (r): r is string => typeof r === 'string' && r.length <= 64,
            )
          : [];
        const userObj = (memberRes.data['user'] || null) as Record<string, unknown> | null;
        const username =
          userObj && typeof userObj['username'] === 'string'
            ? userObj['username'].slice(0, 64)
            : entry.discordUsername;
        const globalName =
          (typeof memberRes.data['nick'] === 'string' && memberRes.data['nick'].trim()) ||
          (userObj && typeof userObj['global_name'] === 'string' && userObj['global_name'].trim()) ||
          (userObj && typeof userObj['username'] === 'string' && userObj['username'].trim()) ||
          entry.displayName;
        const avatarHash =
          userObj && typeof userObj['avatar'] === 'string' ? userObj['avatar'] : null;

        const mappedRole = mapDiscordRolesToAppRole(memberRoles, {
          adminRoleId: storedSettings?.adminRoleId,
          editorRoleId: storedSettings?.editorRoleId,
          modRoleId: storedSettings?.modRoleId,
        });

        const profile: DiscordUserProfile = {
          id: entry.discordId,
          username,
          globalName: String(globalName).slice(0, 80),
          email: null,
          avatarUrl: avatarHash
            ? buildDiscordAvatarUrl(entry.discordId, avatarHash)
            : entry.avatarUrl || null,
          roleIds: memberRoles,
          mappedRole,
          guildId,
          guildRoleSynced: true,
          lastSyncedAt: nowIso,
        };

        const resolved = recordDiscordUserAndResolveRole(profile);
        if (resolved.effectiveRole !== entry.role) {
          updatedCount += 1;
        }
        updateSessionsByUserId(entry.discordId, {
          username: profile.username,
          globalName: profile.globalName,
          avatarUrl: profile.avatarUrl,
          roleIds: profile.roleIds,
          mappedRole: resolved.effectiveRole,
          guildId,
          guildRoleSynced: true,
          lastSyncedAt: nowIso,
        });
      }),
    );
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    checkedCount,
    updatedCount,
    skippedCount,
    botConfigured,
    guildIdConfigured,
    syncedAtMs: Date.now(),
  });
});

app.post('/api/portal/items', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'editor', true);
  if (!ctx) return;
  const parsed = CatalogItemInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const item = createCatalogItem(parsed.data as Record<string, unknown>, ctx.profile);
    res.status(201).json({ item });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid item payload' });
  }
});

app.put('/api/portal/items/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'moderator', true);
  if (!ctx) return;
  const parsed = CatalogItemInputSchema.partial().safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const updated = updateCatalogItem(
      String(req.params.id || ''),
      parsed.data as Record<string, unknown>,
      ctx.role,
    );
    if (!updated) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    res.json({ item: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Update failed' });
  }
});

app.delete('/api/portal/items/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'editor', true);
  if (!ctx) return;
  const ok = deleteCatalogItem(String(req.params.id || ''));
  if (!ok) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/portal/pages', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'editor', true);
  if (!ctx) return;
  const parsed = CustomPageInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const page = createCustomPage(parsed.data as Record<string, unknown>, ctx.profile);
    res.status(201).json({ page });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid page payload' });
  }
});

app.put('/api/portal/pages/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'moderator', true);
  if (!ctx) return;
  const parsed = CustomPageInputSchema.partial().safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const updated = updateCustomPage(
      String(req.params.id || ''),
      parsed.data as Record<string, unknown>,
      ctx.role,
    );
    if (!updated) {
      res.status(404).json({ error: 'Page not found' });
      return;
    }
    res.json({ page: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Update failed' });
  }
});

app.delete('/api/portal/pages/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  const ok = deleteCustomPage(String(req.params.id || ''));
  if (!ok) {
    res.status(404).json({ error: 'Page not found' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/portal/sections', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  const parsed = SectionInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const section = createSection(parsed.data as Record<string, unknown>);
    res.status(201).json({ section });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid section payload' });
  }
});

app.put('/api/portal/sections/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  const parsed = SectionInputSchema.partial().safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const updated = updateSection(
      String(req.params.id || ''),
      parsed.data as Record<string, unknown>,
    );
    if (!updated) {
      res.status(404).json({ error: 'Section not found' });
      return;
    }
    res.json({ section: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Section update failed' });
  }
});

app.delete('/api/portal/sections/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  const reassignTo =
    typeof req.query['reassignTo'] === 'string'
      ? req.query['reassignTo']
      : typeof (req.body as { reassignTo?: unknown } | undefined)?.reassignTo === 'string'
        ? String((req.body as { reassignTo?: unknown }).reassignTo)
        : undefined;
  const result = deleteSection(String(req.params.id || ''), reassignTo);
  if (!result.ok) {
    res.status(result.error === 'Section not found' ? 404 : 400).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

app.put('/api/portal/site-content', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  try {
    const siteContent = updateSiteContent(
      (req.body || {}) as Record<string, unknown>,
      `${ctx.profile.username} (${ctx.profile.id})`,
    );
    res.json({ siteContent });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Site content save failed' });
  }
});

app.post('/api/portal/users', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  const parsed = PreauthorizeUserSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const user = preauthorizeDiscordUser(
      parsed.data.discordId,
      parsed.data.displayName || '',
      parsed.data.role,
    );
    updateSessionsByUserId(user.discordId, { mappedRole: user.role });
    res.status(201).json({ user });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'User creation failed' });
  }
});

app.put('/api/portal/users/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  const parsed = UpdateUserRoleSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const updated = updateTeamUser(
      String(req.params.id || ''),
      parsed.data.role,
      parsed.data.isActive,
    );
    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (!updated.isActive) {
      deleteSessionsByUserId(updated.discordId);
    } else {
      updateSessionsByUserId(updated.discordId, { mappedRole: updated.role });
    }
    res.json({ user: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Role update failed' });
  }
});

app.delete('/api/portal/users/:id', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  const targetId = String(req.params.id || '');
  if (targetId === ctx.profile.id) {
    res.status(400).json({ error: 'You cannot delete your own account.' });
    return;
  }
  const ok = deleteTeamUser(targetId, ctx.profile.id);
  if (!ok) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  deleteSessionsByUserId(targetId);
  res.json({ ok: true });
});

app.put('/api/portal/settings/discord', (req, res) => {
  const ctx = requireDiscordRole(req, res, 'admin', true);
  if (!ctx) return;
  try {
    const settings = updateDiscordSettings(
      (req.body || {}) as Record<string, unknown>,
      `${ctx.profile.username} (${ctx.profile.id})`,
    );
    cachedServerStatus = null;
    res.json({ settings });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Settings save failed' });
  }
});

// ---------- Standalone Blog API (Independent storage & permissions) ----------
let cachedPublicBlogCompressed: { version: number; entry: CompressedJsonEntry } | null = null;

function requireBlogRole(
  req: Request,
  res: Response,
  minRole: BlogRole,
  requireOrigin = false,
): { profile: DiscordUserProfile; blogRole: BlogRole } | null {
  if (requireOrigin && !isOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return null;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!sid || !session) {
    res.status(401).json({ error: 'Please sign in with Discord first.' });
    return null;
  }
  const { role: effectiveAppRole, isActive } = getEffectiveUserRole(
    session.profile.id,
    session.profile.mappedRole,
  );
  if (!isActive) {
    res.status(403).json({ error: 'Account is disabled.' });
    return null;
  }
  const blogRole = resolveUserBlogRole(session.profile.id, effectiveAppRole);
  if (!blogRole || BLOG_ROLE_RANK[blogRole] < BLOG_ROLE_RANK[minRole]) {
    res.status(403).json({ error: 'Insufficient blog permissions.' });
    return null;
  }
  return { profile: session.profile, blogRole };
}

// Public read-only blog listing so visitors can read all guides & updates immediately
app.get('/api/blog/public', (req, res) => {
  const payload = getPublicBlogData();
  if (!cachedPublicBlogCompressed || cachedPublicBlogCompressed.version !== payload.version) {
    cachedPublicBlogCompressed = {
      version: payload.version,
      entry: buildCompressedEntry(payload, `blog-v${payload.version}`),
    };
  }
  sendCompressedEntry(
    req,
    res,
    cachedPublicBlogCompressed.entry,
    'public, max-age=30, stale-while-revalidate=300',
  );
});

app.get('/api/blog/access', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!sid || !session) {
    res.json({
      authenticated: false,
      blogRole: null,
      canPublish: false,
      canEditAll: false,
      canManageAccess: false,
    });
    return;
  }
  const { role: effectiveAppRole, isActive } = getEffectiveUserRole(
    session.profile.id,
    session.profile.mappedRole,
  );
  const blogRole = isActive ? resolveUserBlogRole(session.profile.id, effectiveAppRole) : null;
  res.json({
    authenticated: true,
    blogRole,
    canPublish: Boolean(blogRole),
    canEditAll: Boolean(blogRole && BLOG_ROLE_RANK[blogRole] >= BLOG_ROLE_RANK.editor),
    canManageAccess: Boolean(blogRole && BLOG_ROLE_RANK[blogRole] >= BLOG_ROLE_RANK.admin),
  });
});

app.post('/api/blog/posts/:slug/view', (req, res) => {
  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  if (!allowMetricRequest(req, 120)) {
    res.status(429).json({ error: 'Too many requests' });
    return;
  }
  const slug = String(req.params.slug || '').trim().slice(0, 100);
  if (!slug) {
    res.status(400).json({ error: 'Invalid post identifier' });
    return;
  }
  const ok = incrementBlogPostView(slug);
  res.json({ ok });
});

app.get('/api/blog/manage/overview', (req, res) => {
  const ctx = requireBlogRole(req, res, 'author', false);
  if (!ctx) return;
  res.setHeader('Cache-Control', 'no-store');
  res.json(getBlogManageOverview(ctx.blogRole));
});

app.post('/api/blog/manage/posts', (req, res) => {
  const ctx = requireBlogRole(req, res, 'author', true);
  if (!ctx) return;
  const parsed = BlogPostInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const post = createBlogPost(
      parsed.data as Record<string, unknown>,
      {
        id: ctx.profile.id,
        name: ctx.profile.globalName || ctx.profile.username,
        avatarUrl: ctx.profile.avatarUrl,
      },
      ctx.blogRole,
    );
    cachedPublicBlogCompressed = null;
    res.status(201).json({ post });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Post creation failed' });
  }
});

app.put('/api/blog/manage/posts/:id', (req, res) => {
  const ctx = requireBlogRole(req, res, 'author', true);
  if (!ctx) return;
  const parsed = BlogPostInputSchema.partial().safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const post = updateBlogPost(
      String(req.params.id || ''),
      parsed.data as Record<string, unknown>,
      ctx.profile.id,
      ctx.blogRole,
    );
    cachedPublicBlogCompressed = null;
    res.json({ post });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Post update failed';
    if (msg === 'FORBIDDEN_POST_OWNER') {
      res.status(403).json({ error: 'You can only edit your own blog posts.' });
      return;
    }
    res.status(msg === 'Post not found.' ? 404 : 400).json({ error: msg });
  }
});

app.delete('/api/blog/manage/posts/:id', (req, res) => {
  const ctx = requireBlogRole(req, res, 'author', true);
  if (!ctx) return;
  try {
    const ok = deleteBlogPost(String(req.params.id || ''), ctx.profile.id, ctx.blogRole);
    if (!ok) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    cachedPublicBlogCompressed = null;
    res.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Delete failed';
    if (msg === 'FORBIDDEN_POST_OWNER') {
      res.status(403).json({ error: 'You can only delete your own blog posts.' });
      return;
    }
    res.status(400).json({ error: msg });
  }
});

app.post('/api/blog/manage/categories', (req, res) => {
  const ctx = requireBlogRole(req, res, 'editor', true);
  if (!ctx) return;
  const parsed = BlogCategoryInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const category = upsertBlogCategory(parsed.data as Record<string, unknown>);
    cachedPublicBlogCompressed = null;
    res.json({ category });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Category save failed' });
  }
});

app.delete('/api/blog/manage/categories/:id', (req, res) => {
  const ctx = requireBlogRole(req, res, 'editor', true);
  if (!ctx) return;
  try {
    const ok = deleteBlogCategory(String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    cachedPublicBlogCompressed = null;
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Category delete failed' });
  }
});

app.put('/api/blog/manage/settings', (req, res) => {
  const ctx = requireBlogRole(req, res, 'admin', true);
  if (!ctx) return;
  const parsed = BlogSettingsInputSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: formatZodError(parsed.error) });
    return;
  }
  try {
    const settings = updateBlogSettings(
      parsed.data as Record<string, unknown>,
      `${ctx.profile.username} (${ctx.profile.id})`,
    );
    cachedPublicBlogCompressed = null;
    res.json({ settings });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Settings save failed' });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(
      express.static(distPath, {
        etag: true,
        setHeaders: (res, filePath) => {
          // Only Vite's content-hashed bundles are safe to cache forever.
          const hashed = /[\\/]assets[\\/][^\\/]+-[\w-]{8}\.(js|css)$/.test(filePath);
          res.setHeader(
            'Cache-Control',
            hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
          );
        },
      }),
    );
    app.get(/.*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Global API error boundary so unhandled route exceptions never crash or leak internals
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled request error:', req.method, req.path, err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error' });
  });

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`AL DALEL server listening on http://0.0.0.0:${port}`);
    // Pre-warm public portal, blog & objects catalog caches in the background so first visits are instant
    setImmediate(() => {
      try {
        const version = getDataVersion();
        cachedPublicHttpEntry = {
          version,
          entry: buildCompressedEntry(getPublicData(), `pub-v${version}`),
        };
      } catch {
        // Non-fatal pre-warm
      }
      try {
        const blogPayload = getPublicBlogData();
        cachedPublicBlogCompressed = {
          version: blogPayload.version,
          entry: buildCompressedEntry(blogPayload, `blog-v${blogPayload.version}`),
        };
      } catch {
        // Non-fatal pre-warm
      }
      try {
        const state = loadObjectsCatalog();
        if (state) {
          const catalog = state.data;
          for (const lim of [1, 48]) {
            const slice = state.allIndexed.slice(0, lim);
            const items = slice.map((m) => {
              const catMeta = state.catMap.get(m.category);
              return {
                id: `obj-${m.id}`,
                category: 'objects',
                subType: 'building',
                titleAr: m.name || `Object ${m.id}`,
                titleEn: m.name || `Object ${m.id}`,
                summaryAr: '',
                summaryEn: '',
                contentText: '',
                commandSyntax: '',
                shortcuts: [catMeta?.labelAr || m.category, catMeta?.labelEn || m.category, m.name].filter(
                  Boolean,
                ),
                codeSnippet: '',
                itemCodeId: m.idStr,
                externalUrl: `${catalog.sourceBase}${m.id}`,
                previewImageUrl: `${catalog.thumbnailBase}/${m.id}.png?v=${catalog.version}`,
                tags: m.tags || [],
                searchPriority: 70,
                isPublished: true,
                viewsCount: 0,
                downloadsCount: 0,
                authorName: 'gtastuff.com',
                authorDiscordId: 'system',
                createdAtMs: state.baseTimestamp,
                updatedAtMs: state.baseTimestamp,
              };
            });
            const key = `all||1|${lim}`;
            const payload = {
              items,
              total: catalog.total,
              filteredTotal: state.allIndexed.length,
              page: 1,
              limit: lim,
              totalPages: Math.max(1, Math.ceil(state.allIndexed.length / lim)),
              categories: catalog.categories,
            };
            state.responseCache.set(
              key,
              buildCompressedEntry(
                payload,
                `obj-${state.baseTimestamp}-${crypto.createHash('sha1').update(key).digest('hex').slice(0, 10)}`,
              ),
            );
          }
        }
      } catch {
        // Non-fatal pre-warm
      }
    });
  });

  // Reverse-proxy-friendly keep-alive timeouts (prevents random 502 resets behind Cloud Run / nginx)
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection:', reason);
  });

  const gracefulShutdown = () => {
    stopDiscordPresenceMonitor();
    flushPendingSaveSync();
    flushPendingBlogSaveSync();
    flushPendingSessionsSaveSync();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGINT', gracefulShutdown);
  process.once('SIGTERM', gracefulShutdown);
}

startServer();
