import crypto from 'node:crypto';

export type BotsPresenceStatus =
  | 'ready'
  | 'connecting'
  | 'needs_bot'
  | 'missing_intents'
  | 'unavailable';

export interface BotCountsSnapshot {
  totalBots: number | null;
  onlineBots: number | null;
  offlineBots: number | null;
  botsStatus: BotsPresenceStatus;
  updatedAtMs: number;
}

interface DiscordGatewayPayload {
  op: number;
  d: Record<string, unknown> | number | boolean | null;
  s?: number | null;
  t?: string | null;
}

interface MonitorState {
  key: string;
  botToken: string;
  guildId: string;
  ws: WebSocket | null;
  heartbeatTimer: ReturnType<typeof setInterval> | null;
  initialHeartbeatTimer: ReturnType<typeof setTimeout> | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  seq: number | null;
  heartbeatAcked: boolean;
  reconnectAttempts: number;
  stopped: boolean;
  status: BotsPresenceStatus;
  botIds: Set<string>;
  onlineBotIds: Set<string>;
  guildReady: boolean;
  updatedAtMs: number;
  readyWaiters: Array<() => void>;
}

const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';
// GUILDS (1) | GUILD_MEMBERS (2) | GUILD_PRESENCES (256)
const GATEWAY_INTENTS = (1 << 0) | (1 << 1) | (1 << 8);
const MAX_RECONNECT_ATTEMPTS = 5;
const ONLINE_STATUSES = new Set(['online', 'idle', 'dnd']);
const DISCORD_API_BASE = 'https://discord.com/api/v10';

let monitor: MonitorState | null = null;

function hashConfigKey(botToken: string, guildId: string): string {
  return crypto.createHash('sha256').update(`${guildId}:${botToken}`).digest('hex').slice(0, 16);
}

function clearTimers(state: MonitorState): void {
  if (state.initialHeartbeatTimer) {
    clearTimeout(state.initialHeartbeatTimer);
    state.initialHeartbeatTimer = null;
  }
  if (state.heartbeatTimer) {
    clearInterval(state.heartbeatTimer);
    state.heartbeatTimer = null;
  }
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
}

function notifyWaiters(state: MonitorState): void {
  const waiters = state.readyWaiters.splice(0);
  for (const resolve of waiters) resolve();
}

function ingestMembersAndPresences(
  state: MonitorState,
  membersRaw: unknown,
  presencesRaw: unknown,
  resetExisting: boolean,
): void {
  if (resetExisting) {
    state.botIds.clear();
    state.onlineBotIds.clear();
  }

  if (Array.isArray(membersRaw)) {
    for (const entry of membersRaw) {
      if (!entry || typeof entry !== 'object') continue;
      const user = (entry as Record<string, unknown>)['user'];
      if (!user || typeof user !== 'object') continue;
      const userObj = user as Record<string, unknown>;
      const id = typeof userObj['id'] === 'string' ? userObj['id'] : '';
      if (!id) continue;
      if (userObj['bot'] === true) {
        state.botIds.add(id);
      }
    }
  }

  if (Array.isArray(presencesRaw)) {
    for (const entry of presencesRaw) {
      if (!entry || typeof entry !== 'object') continue;
      const p = entry as Record<string, unknown>;
      const user = p['user'];
      if (!user || typeof user !== 'object') continue;
      const id = typeof (user as Record<string, unknown>)['id'] === 'string'
        ? ((user as Record<string, unknown>)['id'] as string)
        : '';
      if (!id || !state.botIds.has(id)) continue;
      const presenceStatus = typeof p['status'] === 'string' ? p['status'] : 'offline';
      if (ONLINE_STATUSES.has(presenceStatus)) {
        state.onlineBotIds.add(id);
      } else {
        state.onlineBotIds.delete(id);
      }
    }
  }

  state.updatedAtMs = Date.now();
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // ignore transient send failures; close handler manages recovery
  }
}

function scheduleReconnect(state: MonitorState): void {
  if (state.stopped || monitor !== state) return;
  if (state.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
    if (!state.guildReady) state.status = 'unavailable';
    notifyWaiters(state);
    return;
  }
  const attempt = state.reconnectAttempts++;
  const baseMs = Math.min(60_000, 2_000 * Math.pow(2, attempt));
  const jitterMs = Math.floor(Math.random() * 1_000);
  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = null;
    if (!state.stopped && monitor === state) {
      connectGateway(state);
    }
  }, baseMs + jitterMs);
}

function connectGateway(state: MonitorState): void {
  if (state.stopped || typeof globalThis.WebSocket !== 'function') {
    state.status = 'unavailable';
    notifyWaiters(state);
    return;
  }

  clearTimers(state);
  if (state.ws) {
    try {
      state.ws.close();
    } catch {
      // ignore
    }
    state.ws = null;
  }

  if (!state.guildReady) {
    state.status = 'connecting';
  }
  state.heartbeatAcked = true;
  state.seq = null;

  let ws: WebSocket;
  try {
    ws = new WebSocket(GATEWAY_URL);
  } catch {
    state.status = 'unavailable';
    notifyWaiters(state);
    return;
  }
  state.ws = ws;

  ws.onmessage = (event) => {
    if (state.stopped || state.ws !== ws) return;
    let payload: DiscordGatewayPayload | null = null;
    try {
      payload = JSON.parse(String(event.data)) as DiscordGatewayPayload;
    } catch {
      return;
    }
    if (!payload || typeof payload !== 'object') return;
    if (typeof payload.s === 'number') state.seq = payload.s;

    if (payload.op === 10 && payload.d && typeof payload.d === 'object') {
      const intervalRaw = (payload.d as Record<string, unknown>)['heartbeat_interval'];
      const interval = typeof intervalRaw === 'number' && intervalRaw >= 1000 ? intervalRaw : 41_250;

      const sendHeartbeat = () => {
        if (!state.heartbeatAcked) {
          try {
            ws.close(4000, 'Heartbeat timeout');
          } catch {
            // ignore
          }
          return;
        }
        state.heartbeatAcked = false;
        sendJson(ws, { op: 1, d: state.seq });
      };

      state.initialHeartbeatTimer = setTimeout(() => {
        state.initialHeartbeatTimer = null;
        sendHeartbeat();
        state.heartbeatTimer = setInterval(sendHeartbeat, interval);
      }, Math.floor(interval * Math.random()));

      sendJson(ws, {
        op: 2,
        d: {
          token: state.botToken,
          intents: GATEWAY_INTENTS,
          properties: {
            os: 'linux',
            browser: 'al-dalel-portal',
            device: 'al-dalel-portal',
          },
        },
      });
      return;
    }

    if (payload.op === 11) {
      state.heartbeatAcked = true;
      return;
    }

    if (payload.op === 1) {
      sendJson(ws, { op: 1, d: state.seq });
      return;
    }

    if (payload.op === 7 || payload.op === 9) {
      try {
        ws.close(4000, 'Reconnect requested');
      } catch {
        // ignore
      }
      return;
    }

    if (payload.op !== 0 || !payload.d || typeof payload.d !== 'object') return;
    const data = payload.d as Record<string, unknown>;

    if (payload.t === 'READY') {
      state.reconnectAttempts = 0;
      return;
    }

    if (payload.t === 'GUILD_CREATE' && data['id'] === state.guildId) {
      ingestMembersAndPresences(state, data['members'], data['presences'], true);
      state.guildReady = true;
      state.status = 'ready';

      const memberCount =
        typeof data['member_count'] === 'number' ? data['member_count'] : 0;
      const loadedMembers = Array.isArray(data['members']) ? data['members'].length : 0;
      if (memberCount > loadedMembers && memberCount <= 25_000) {
        sendJson(ws, {
          op: 8,
          d: {
            guild_id: state.guildId,
            query: '',
            limit: 0,
            presences: true,
          },
        });
      } else {
        notifyWaiters(state);
      }
      return;
    }

    if (payload.t === 'GUILD_MEMBERS_CHUNK' && data['guild_id'] === state.guildId) {
      ingestMembersAndPresences(state, data['members'], data['presences'], false);
      state.guildReady = true;
      state.status = 'ready';
      const chunkIndex = typeof data['chunk_index'] === 'number' ? data['chunk_index'] : 0;
      const chunkCount = typeof data['chunk_count'] === 'number' ? data['chunk_count'] : 1;
      if (chunkIndex + 1 >= chunkCount) {
        notifyWaiters(state);
      }
      return;
    }

    if (payload.t === 'PRESENCE_UPDATE' && data['guild_id'] === state.guildId) {
      const user = data['user'];
      if (!user || typeof user !== 'object') return;
      const id = typeof (user as Record<string, unknown>)['id'] === 'string'
        ? ((user as Record<string, unknown>)['id'] as string)
        : '';
      if (!id || !state.botIds.has(id)) return;
      const presenceStatus = typeof data['status'] === 'string' ? data['status'] : 'offline';
      if (ONLINE_STATUSES.has(presenceStatus)) {
        state.onlineBotIds.add(id);
      } else {
        state.onlineBotIds.delete(id);
      }
      state.updatedAtMs = Date.now();
      return;
    }

    if (payload.t === 'GUILD_MEMBER_ADD' && data['guild_id'] === state.guildId) {
      const user = data['user'];
      if (!user || typeof user !== 'object') return;
      const userObj = user as Record<string, unknown>;
      const id = typeof userObj['id'] === 'string' ? userObj['id'] : '';
      if (id && userObj['bot'] === true) {
        state.botIds.add(id);
        state.updatedAtMs = Date.now();
      }
      return;
    }

    if (payload.t === 'GUILD_MEMBER_REMOVE' && data['guild_id'] === state.guildId) {
      const user = data['user'];
      if (!user || typeof user !== 'object') return;
      const id = typeof (user as Record<string, unknown>)['id'] === 'string'
        ? ((user as Record<string, unknown>)['id'] as string)
        : '';
      if (id) {
        state.botIds.delete(id);
        state.onlineBotIds.delete(id);
        state.updatedAtMs = Date.now();
      }
    }
  };

  ws.onclose = (event) => {
    if (state.ws !== ws) return;
    clearTimers(state);
    state.ws = null;
    if (state.stopped || monitor !== state) return;

    // 4014 = Disallowed intent(s) (Server Members / Presence Intent not enabled)
    if (event.code === 4014) {
      state.status = 'missing_intents';
      state.guildReady = false;
      notifyWaiters(state);
      return;
    }
    // 4004 = Authentication failed
    if (event.code === 4004) {
      state.status = 'unavailable';
      state.guildReady = false;
      notifyWaiters(state);
      return;
    }

    scheduleReconnect(state);
  };

  ws.onerror = () => {
    // onclose runs immediately after onerror
  };
}

export function stopDiscordPresenceMonitor(): void {
  if (!monitor) return;
  const current = monitor;
  monitor = null;
  current.stopped = true;
  clearTimers(current);
  notifyWaiters(current);
  if (current.ws) {
    try {
      current.ws.close(1000, 'Shutdown');
    } catch {
      // ignore
    }
    current.ws = null;
  }
}

async function fetchTotalBotsViaRest(botToken: string, guildId: string): Promise<number | null> {
  let after = '0';
  let totalBots = 0;
  for (let page = 0; page < 5; page++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `${DISCORD_API_BASE}/guilds/${encodeURIComponent(guildId)}/members?limit=1000&after=${encodeURIComponent(after)}`;
      const resp = await fetch(url, {
        headers: { Authorization: `Bot ${botToken}` },
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const list = (await resp.json().catch(() => null)) as unknown;
      if (!Array.isArray(list)) return null;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const user = (item as Record<string, unknown>)['user'];
        if (user && typeof user === 'object' && (user as Record<string, unknown>)['bot'] === true) {
          totalBots++;
        }
      }
      if (list.length < 1000) break;
      const last = list[list.length - 1] as Record<string, unknown> | undefined;
      const lastUser = last?.['user'] as Record<string, unknown> | undefined;
      const nextAfter = typeof lastUser?.['id'] === 'string' ? lastUser['id'] : '';
      if (!nextAfter || nextAfter === after) break;
      after = nextAfter;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return totalBots;
}

export async function getDiscordBotPresenceCounts(
  botToken: string,
  guildId: string,
  forceRefresh = false,
): Promise<BotCountsSnapshot> {
  const key = hashConfigKey(botToken, guildId);

  if (!monitor || monitor.key !== key) {
    stopDiscordPresenceMonitor();
    monitor = {
      key,
      botToken,
      guildId,
      ws: null,
      heartbeatTimer: null,
      initialHeartbeatTimer: null,
      reconnectTimer: null,
      seq: null,
      heartbeatAcked: true,
      reconnectAttempts: 0,
      stopped: false,
      status: 'connecting',
      botIds: new Set(),
      onlineBotIds: new Set(),
      guildReady: false,
      updatedAtMs: Date.now(),
      readyWaiters: [],
    };
    connectGateway(monitor);
  } else if (forceRefresh && (monitor.status === 'unavailable' || monitor.status === 'missing_intents')) {
    monitor.reconnectAttempts = 0;
    connectGateway(monitor);
  }

  const state = monitor;
  if (!state.guildReady && state.status === 'connecting') {
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve();
      };
      const timeout = setTimeout(finish, 2800);
      state.readyWaiters.push(finish);
    });
  }

  if (state.guildReady && state.status === 'ready') {
    const totalBots = state.botIds.size;
    let onlineBots = 0;
    for (const id of state.onlineBotIds) {
      if (state.botIds.has(id)) onlineBots++;
    }
    return {
      totalBots,
      onlineBots,
      offlineBots: Math.max(0, totalBots - onlineBots),
      botsStatus: 'ready',
      updatedAtMs: state.updatedAtMs,
    };
  }

  // Fallback: if Presence Intent is disabled (4014), try counting total bots via REST
  if (state.status === 'missing_intents') {
    const restTotal = await fetchTotalBotsViaRest(botToken, guildId);
    return {
      totalBots: restTotal,
      onlineBots: null,
      offlineBots: null,
      botsStatus: 'missing_intents',
      updatedAtMs: Date.now(),
    };
  }

  return {
    totalBots: null,
    onlineBots: null,
    offlineBots: null,
    botsStatus: state.status,
    updatedAtMs: Date.now(),
  };
}
