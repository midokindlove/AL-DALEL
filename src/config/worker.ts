import type { AppRole, DiscordServerStatus, DiscordUserProfile } from '../types/portal';

// Optional external Cloudflare Worker base URL (only used when explicitly configured via env).
// By default, all API & auth requests go cleanly to the same-origin Express backend (/api/*).
const ENV_WORKER_BASE = (
  (typeof import.meta !== 'undefined' &&
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_WORKER_BASE_URL) ||
  ''
).replace(/\/+$/, '');

export const WORKER_BASE_URL = ENV_WORKER_BASE;
export const USE_EXTERNAL_WORKER = Boolean(ENV_WORKER_BASE);
export const WORKER_AUTH_LOGIN_URL = ENV_WORKER_BASE
  ? `${ENV_WORKER_BASE}/api/auth/discord/login`
  : '';
export const WORKER_AUTH_ME_URL = ENV_WORKER_BASE ? `${ENV_WORKER_BASE}/api/auth/me` : '';
export const WORKER_AUTH_LOGOUT_URL = ENV_WORKER_BASE ? `${ENV_WORKER_BASE}/api/auth/logout` : '';
export const WORKER_SERVER_STATUS_URL = ENV_WORKER_BASE
  ? `${ENV_WORKER_BASE}/api/portal/admin/server-status`
  : '';

/**
 * Converts root-relative "/assets/..." paths to "./assets/..." and rejects unsafe URL schemes.
 */
export function toRelativeAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^\s*(?:javascript|vbscript|data):/i.test(trimmed)) return '';
  if (trimmed.startsWith('/assets/')) return `.${trimmed}`;
  if (trimmed.startsWith('/src/assets/')) return `.${trimmed}`;
  return trimmed;
}

function buildAvatarUrl(raw: Record<string, unknown>, id: string): string | null {
  const direct = raw['avatarUrl'] ?? raw['avatar_url'];
  if (typeof direct === 'string' && /^https:\/\/cdn\.discordapp\.com\//.test(direct)) {
    return direct;
  }
  const avatar = raw['avatar'];
  if (typeof avatar === 'string' && avatar.trim()) {
    if (/^https:\/\/cdn\.discordapp\.com\//.test(avatar.trim())) {
      return avatar.trim();
    }
    if (/^\d{15,25}$/.test(id) && /^[a-zA-Z0-9_]+$/.test(avatar.trim())) {
      const ext = avatar.trim().startsWith('a_') ? 'gif' : 'png';
      return `https://cdn.discordapp.com/avatars/${id}/${avatar.trim()}.${ext}?size=128`;
    }
  }
  return null;
}

export function normalizeWorkerUser(payload: unknown): DiscordUserProfile | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;

  if (root['authenticated'] === false || root['connected'] === false) {
    return null;
  }

  const candidate =
    root['user'] && typeof root['user'] === 'object'
      ? (root['user'] as Record<string, unknown>)
      : root;

  const rawUsername =
    typeof candidate['username'] === 'string'
      ? candidate['username'].trim()
      : typeof candidate['name'] === 'string'
        ? candidate['name'].trim()
        : '';

  const rawId =
    typeof candidate['id'] === 'string' || typeof candidate['id'] === 'number'
      ? String(candidate['id']).trim()
      : typeof candidate['userId'] === 'string'
        ? candidate['userId'].trim()
        : '';

  if (!rawUsername && !rawId) {
    return null;
  }

  const mappedRoleRaw = candidate['mappedRole'];
  const isAdmin =
    candidate['isAdmin'] === true || root['isAdmin'] === true || mappedRoleRaw === 'admin';
  const isMod =
    candidate['isMod'] === true ||
    root['isMod'] === true ||
    mappedRoleRaw === 'moderator' ||
    mappedRoleRaw === 'editor';

  const mappedRole: AppRole =
    mappedRoleRaw === 'admin' ||
    mappedRoleRaw === 'editor' ||
    mappedRoleRaw === 'moderator' ||
    mappedRoleRaw === 'member'
      ? mappedRoleRaw
      : isAdmin
        ? 'admin'
        : isMod
          ? 'moderator'
          : 'member';

  const globalName =
    typeof candidate['globalName'] === 'string' && candidate['globalName'].trim()
      ? candidate['globalName'].trim()
      : typeof candidate['global_name'] === 'string' && candidate['global_name'].trim()
        ? candidate['global_name'].trim()
        : typeof candidate['displayName'] === 'string' && candidate['displayName'].trim()
          ? candidate['displayName'].trim()
          : rawUsername || 'Discord User';

  const roleIds = Array.isArray(candidate['roleIds'])
    ? candidate['roleIds'].filter((r): r is string => typeof r === 'string')
    : Array.isArray(candidate['roles'])
      ? candidate['roles'].filter((r): r is string => typeof r === 'string')
      : [];

  const guildId =
    typeof candidate['guildId'] === 'string' && candidate['guildId'].trim()
      ? candidate['guildId'].trim()
      : typeof candidate['guild_id'] === 'string' && candidate['guild_id'].trim()
        ? candidate['guild_id'].trim()
        : null;

  return {
    id: rawId || rawUsername,
    username: rawUsername || globalName,
    globalName,
    email: typeof candidate['email'] === 'string' ? candidate['email'] : null,
    avatarUrl: buildAvatarUrl(candidate, rawId),
    roleIds,
    mappedRole,
    isAdmin: mappedRole === 'admin',
    isMod: mappedRole === 'admin' || mappedRole === 'editor' || mappedRole === 'moderator',
    guildId,
    guildRoleSynced: Boolean(
      candidate['guildRoleSynced'] ?? candidate['inGuild'] ?? guildId ?? false,
    ),
    lastSyncedAt: new Date().toISOString(),
  };
}

function toNullableNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function toSafeHttpsUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function normalizeWorkerServerStatus(payload: unknown): DiscordServerStatus | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;
  const data =
    root['data'] && typeof root['data'] === 'object'
      ? (root['data'] as Record<string, unknown>)
      : root;

  const statusRaw = data['status'];
  const status: DiscordServerStatus['status'] =
    statusRaw === 'online' || statusRaw === 'offline' || statusRaw === 'unconfigured'
      ? statusRaw
      : 'unconfigured';

  const sourceRaw = data['source'];
  const source: DiscordServerStatus['source'] =
    sourceRaw === 'bot' || sourceRaw === 'invite' || sourceRaw === 'none' ? sourceRaw : 'none';

  const botsStatusRaw = data['botsStatus'];
  const botsStatus: DiscordServerStatus['botsStatus'] =
    botsStatusRaw === 'ready' ||
    botsStatusRaw === 'connecting' ||
    botsStatusRaw === 'needs_bot' ||
    botsStatusRaw === 'missing_intents' ||
    botsStatusRaw === 'unavailable'
      ? botsStatusRaw
      : 'needs_bot';

  return {
    status,
    source,
    serverName: typeof data['serverName'] === 'string' ? data['serverName'] : null,
    serverIconUrl: toSafeHttpsUrl(data['serverIconUrl']),
    totalMembers: toNullableNumber(data['totalMembers']),
    onlineMembers: toNullableNumber(data['onlineMembers']),
    offlineMembers: toNullableNumber(data['offlineMembers']),
    totalBots: toNullableNumber(data['totalBots']),
    onlineBots: toNullableNumber(data['onlineBots']),
    offlineBots: toNullableNumber(data['offlineBots']),
    botsStatus,
    checkedAtMs:
      typeof data['checkedAtMs'] === 'number' && Number.isFinite(data['checkedAtMs'])
        ? data['checkedAtMs']
        : Date.now(),
    ...(typeof data['message'] === 'string' ? { message: data['message'] } : {}),
  };
}
