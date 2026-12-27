import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days sliding
const MAX_SESSIONS = 5000;
const SESSIONS_DATA_DIR = path.resolve('data');
const SESSIONS_FILE = path.join(SESSIONS_DATA_DIR, 'al-dalel-sessions.json');
const SAVE_DEBOUNCE_MS = 1500;

export type AppRole = 'admin' | 'editor' | 'moderator' | 'member';

export interface DiscordUserProfile {
  id: string;
  username: string;
  globalName: string;
  email: string | null;
  avatarUrl: string | null;
  roleIds: string[];
  mappedRole: AppRole;
  guildId: string | null;
  guildRoleSynced: boolean;
  lastSyncedAt: string;
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

export interface SessionEntry {
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: number | null;
  lastDiscordCheckMs: number;
  profile: DiscordUserProfile;
  expiresAt: number;
}

interface PersistedSessionRecord {
  encAccessToken: string | null;
  encRefreshToken: string | null;
  tokenExpiresAt: number | null;
  lastDiscordCheckMs: number;
  profile: DiscordUserProfile;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __aldalelOauthPendingStates?: Map<string, PendingStateEntry>;
  __aldalelOauthSessions?: Map<string, SessionEntry>;
  __aldalelOauthSessionsLoaded?: boolean;
};

const pendingStates = (globalStore.__aldalelOauthPendingStates ??= new Map());
// Keyed by sha256(sessionId) so raw session tokens never sit in memory keys or on disk
const sessions = (globalStore.__aldalelOauthSessions ??= new Map());
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let sessionsDirty = false;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  requestHostHeader?: string | string[] | undefined,
  forwardedHostHeader?: string | string[] | undefined,
): boolean {
  if (!originHeader) return false;
  try {
    const originUrl = new URL(originHeader);
    if (originUrl.origin === getExpectedOrigin()) return true;

    const rawForwarded = Array.isArray(forwardedHostHeader)
      ? forwardedHostHeader[0]
      : forwardedHostHeader;
    const rawHost = Array.isArray(requestHostHeader) ? requestHostHeader[0] : requestHostHeader;
    const candidateHosts = [rawForwarded, rawHost]
      .flatMap((v) => String(v || '').split(','))
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);

    if (candidateHosts.includes(originUrl.host.toLowerCase())) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32);

function deriveEncryptionKey(): Buffer {
  const secret = (
    process.env['SESSION_SECRET'] ||
    process.env['DISCORD_CLIENT_SECRET'] ||
    ''
  ).trim();
  if (!secret) return EPHEMERAL_SESSION_KEY;
  return crypto.createHash('sha256').update(`aldalel-sess-v1:${secret}`, 'utf8').digest();
}

function encryptToken(value: string | null): string | null {
  if (!value) return null;
  const key = deriveEncryptionKey();
  if (!key) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

function decryptToken(payload: string | null): string | null {
  if (!payload) return null;
  const key = deriveEncryptionKey();
  if (!key) return null;
  try {
    const parts = payload.split('.');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    // Key rotated or corrupted token; caller will gracefully fall back to Bot API or re-auth
    return null;
  }
}

function serializeSessions(): string {
  const now = Date.now();
  const out: Record<string, PersistedSessionRecord> = {};
  for (const [sidHash, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) continue;
    out[sidHash] = {
      encAccessToken: encryptToken(entry.accessToken || null),
      encRefreshToken: encryptToken(entry.refreshToken),
      tokenExpiresAt: entry.tokenExpiresAt,
      lastDiscordCheckMs: entry.lastDiscordCheckMs,
      profile: entry.profile,
      expiresAt: entry.expiresAt,
    };
  }
  return JSON.stringify(out);
}

function writeSessionsSync(): void {
  try {
    if (!fs.existsSync(SESSIONS_DATA_DIR)) {
      fs.mkdirSync(SESSIONS_DATA_DIR, { recursive: true });
    }
    const tmpPath = `${SESSIONS_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, serializeSessions(), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, SESSIONS_FILE);
    sessionsDirty = false;
  } catch (err) {
    console.error('Failed to persist OAuth sessions:', err);
  }
}

function scheduleSessionsSave(): void {
  sessionsDirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (!sessionsDirty) return;
    const payload = serializeSessions();
    sessionsDirty = false;
    fs.mkdir(SESSIONS_DATA_DIR, { recursive: true }, () => {
      const tmpPath = `${SESSIONS_FILE}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFile(tmpPath, payload, { encoding: 'utf8', mode: 0o600 }, (err) => {
        if (err) return;
        fs.rename(tmpPath, SESSIONS_FILE, () => undefined);
      });
    });
  }, SAVE_DEBOUNCE_MS);
}

export function flushPendingSessionsSaveSync(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (sessionsDirty) {
    writeSessionsSync();
  }
}

function ensureSessionsLoaded(): void {
  if (globalStore.__aldalelOauthSessionsLoaded) return;
  globalStore.__aldalelOauthSessionsLoaded = true;
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return;
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, PersistedSessionRecord>;
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const [sidHash, rec] of Object.entries(parsed)) {
      if (!rec || typeof rec !== 'object') continue;
      if (typeof rec.expiresAt !== 'number' || rec.expiresAt <= now) continue;
      if (!rec.profile || typeof rec.profile.id !== 'string') continue;
      if (!/^[a-f0-9]{64}$/.test(sidHash)) continue;
      sessions.set(sidHash, {
        accessToken: decryptToken(rec.encAccessToken) || '',
        refreshToken: decryptToken(rec.encRefreshToken),
        tokenExpiresAt: typeof rec.tokenExpiresAt === 'number' ? rec.tokenExpiresAt : null,
        lastDiscordCheckMs: 0, // Always re-verify with Discord after server restart
        profile: rec.profile,
        expiresAt: rec.expiresAt,
      });
    }
  } catch (err) {
    console.error('Failed to load persisted OAuth sessions:', err);
  }
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function saveSession(
  sessionId: string,
  accessToken: string,
  profile: DiscordUserProfile,
  opts?: { refreshToken?: string | null; tokenExpiresAt?: number | null },
): void {
  ensureSessionsLoaded();
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  const sidHash = sha256Hex(sessionId);
  sessions.set(sidHash, {
    accessToken,
    refreshToken: opts?.refreshToken ?? null,
    tokenExpiresAt: opts?.tokenExpiresAt ?? null,
    lastDiscordCheckMs: now,
    profile,
    expiresAt: now + SESSION_TTL_MS,
  });
  writeSessionsSync();
}

export function getSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  ensureSessionsLoaded();
  const sidHash = sha256Hex(sessionId);
  const entry = sessions.get(sidHash);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sidHash);
    scheduleSessionsSave();
    return null;
  }
  return entry;
}

export function updateSessionTokens(
  sessionId: string,
  accessToken: string,
  refreshToken: string | null,
  tokenExpiresAt: number | null,
): void {
  const existing = getSession(sessionId);
  if (!existing) return;
  existing.accessToken = accessToken;
  if (refreshToken) existing.refreshToken = refreshToken;
  existing.tokenExpiresAt = tokenExpiresAt;
  existing.expiresAt = Date.now() + SESSION_TTL_MS;
  scheduleSessionsSave();
}

export function updateSessionProfile(
  sessionId: string,
  profile: DiscordUserProfile,
  markChecked = true,
): void {
  const existing = getSession(sessionId);
  if (!existing) return;
  const now = Date.now();
  existing.profile = profile;
  if (markChecked) existing.lastDiscordCheckMs = now;
  existing.expiresAt = now + SESSION_TTL_MS;
  scheduleSessionsSave();
}

export function touchSessionExpiry(sessionId: string): void {
  const existing = getSession(sessionId);
  if (!existing) return;
  existing.expiresAt = Date.now() + SESSION_TTL_MS;
  scheduleSessionsSave();
}

export function markSessionChecked(sessionId: string): void {
  const existing = getSession(sessionId);
  if (!existing) return;
  const now = Date.now();
  existing.lastDiscordCheckMs = now;
  existing.expiresAt = now + SESSION_TTL_MS;
  scheduleSessionsSave();
}

export function updateSessionsByUserId(
  userId: string,
  patch: Partial<DiscordUserProfile>,
): number {
  ensureSessionsLoaded();
  const now = Date.now();
  let count = 0;
  for (const [sidHash, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) {
      sessions.delete(sidHash);
      continue;
    }
    if (entry.profile.id === userId) {
      entry.profile = { ...entry.profile, ...patch };
      count += 1;
    }
  }
  if (count > 0) scheduleSessionsSave();
  return count;
}

export function deleteSession(sessionId: string | undefined): void {
  if (!sessionId) return;
  ensureSessionsLoaded();
  const sidHash = sha256Hex(sessionId);
  if (sessions.delete(sidHash)) {
    writeSessionsSync();
  }
}

export function deleteSessionsByUserId(userId: string): number {
  ensureSessionsLoaded();
  let count = 0;
  for (const [sidHash, entry] of sessions.entries()) {
    if (entry.profile.id === userId) {
      sessions.delete(sidHash);
      count += 1;
    }
  }
  if (count > 0) writeSessionsSync();
  return count;
}

export function mapDiscordRolesToAppRole(
  roleIds: string[],
  overrides?: { adminRoleId?: string; editorRoleId?: string; modRoleId?: string },
): AppRole {
  const adminRoleId = (overrides?.adminRoleId || process.env['DISCORD_ADMIN_ROLE_ID'] || '').trim();
  const editorRoleId = (overrides?.editorRoleId || process.env['DISCORD_EDITOR_ROLE_ID'] || '').trim();
  const modRoleId = (overrides?.modRoleId || process.env['DISCORD_MOD_ROLE_ID'] || '').trim();

  if (adminRoleId && roleIds.includes(adminRoleId)) return 'admin';
  if (editorRoleId && roleIds.includes(editorRoleId)) return 'editor';
  if (modRoleId && roleIds.includes(modRoleId)) return 'moderator';
  return 'member';
}

export function buildDiscordAvatarUrl(userId: string, avatarHash: string | null | undefined): string | null {
  if (!avatarHash) return null;
  const ext = avatarHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${encodeURIComponent(userId)}/${encodeURIComponent(avatarHash)}.${ext}?size=128`;
}

function escapeHtmlText(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isStaffAppRole(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'editor' || role === 'moderator';
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  opts?: {
    title?: string;
    message?: string;
    returnHref?: string;
    errorCode?: string;
  },
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        error: errorMessage || 'Authentication failed',
        ...(opts?.errorCode ? { code: opts.errorCode } : {}),
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const titleText = escapeHtmlText(
    opts?.title || (success ? 'تم تسجيل الدخول بنجاح' : 'تعذّر إتمام تسجيل الدخول'),
  );
  const statusText = escapeHtmlText(
    opts?.message ||
      (success
        ? 'يمكنك إغلاق هذه النافذة والعودة إلى الموقع. / Signed in successfully. This window will close automatically.'
        : 'حدث خطأ أثناء المصادقة. أغلق هذه النافذة وحاول مجدداً. / Authentication failed. You can close this window and try again.'),
  );
  const returnHref =
    opts?.returnHref && /^\/(?:[a-zA-Z0-9_?=&%-]*)$/.test(opts.returnHref)
      ? opts.returnHref
      : '/';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AL DALEL - Discord Auth</title>
    <style>
      body { background: #0B0C0E; color: #F4F1EA; font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; text-align: center; padding: 24px; box-sizing: border-box; }
      .card { max-width: 400px; width: 100%; background: #141518; border: 1px solid #272930; border-radius: 16px; padding: 28px 24px; }
      h1 { font-size: 19px; margin: 0 0 10px; color: ${success ? '#7CE3A0' : '#F69894'}; }
      p { margin: 0 0 22px; line-height: 1.75; font-size: 13px; color: #A19E95; }
      .actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
      button, a { display: inline-flex; align-items: center; justify-content: center; padding: 10px 18px; border-radius: 10px; font-size: 13px; font-weight: 600; text-decoration: none; cursor: pointer; border: none; }
      button { background: #E89B2D; color: #0B0C0E; }
      a { background: #1B1D21; color: #F4F1EA; border: 1px solid #272930; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${titleText}</h1>
      <p>${statusText}</p>
      <div class="actions">
        <a href="${escapeHtmlText(returnHref)}">العودة للموقع</a>
        <button type="button" onclick="window.close()">إغلاق النافذة</button>
      </div>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        var sentOpener = false;
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, window.location.origin);
            sentOpener = true;
          }
        } catch (e) {}
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('al_dalel_auth_channel');
            ch.postMessage(msg);
            setTimeout(function () { try { ch.close(); } catch (e) {} }, 300);
          }
        } catch (e) {}
        try {
          localStorage.setItem('al_dalel_auth_event', JSON.stringify({ type: msg.type, error: msg.error || '', code: msg.code || '', ts: Date.now() }));
          setTimeout(function () { try { localStorage.removeItem('al_dalel_auth_event'); } catch (e) {} }, 500);
        } catch (e) {}
        if (sentOpener) {
          try { window.close(); } catch (e) {}
          setTimeout(function () { try { window.close(); } catch (e) {} }, 300);
        }
      })();
    </script>
  </body>
</html>`;
}
