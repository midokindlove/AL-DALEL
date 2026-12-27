import type {
  AppRole,
  CatalogItem,
  CategoryId,
  CustomPage,
  DiscordEnvDiagnostics,
  DiscordServerStatus,
  PortalSection,
  SectionFieldKey,
  SectionTemplateId,
  SiteContent,
  SiteSettings,
  StorageType,
  SubTypeId,
  TeamUser,
} from '../types/portal';
import {
  normalizeWorkerServerStatus,
  toRelativeAssetUrl,
  USE_EXTERNAL_WORKER,
  WORKER_SERVER_STATUS_URL,
} from '../config/worker';
import { orStatic, staticObjects, staticPortal } from './staticData';

export type PortalSyncScope = 'all' | 'content' | 'auth' | 'settings';

const SYNC_CHANNEL_NAME = 'aldalel-portal-sync';
const SYNC_STORAGE_KEY = 'aldalel_sync_event';
const TAB_INSTANCE_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export function emitPortalSync(scope: PortalSyncScope = 'all'): void {
  const payload = { scope, ts: Date.now(), sender: TAB_INSTANCE_ID };
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors in restricted iframes
  }
  try {
    window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function subscribePortalSync(onSync: (scope: PortalSyncScope) => void): () => void {
  let ch: BroadcastChannel | null = null;
  const handlePayload = (raw: unknown) => {
    if (raw && typeof raw === 'object' && 'sender' in raw) {
      if ((raw as { sender?: string }).sender === TAB_INSTANCE_ID) return;
    }
    const scope =
      raw && typeof raw === 'object' && 'scope' in raw
        ? ((raw as { scope?: string }).scope as PortalSyncScope)
        : 'all';
    const valid: PortalSyncScope =
      scope === 'content' || scope === 'auth' || scope === 'settings' ? scope : 'all';
    onSync(valid);
  };

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.onmessage = (event) => handlePayload(event.data);
    }
  } catch {
    ch = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== SYNC_STORAGE_KEY || !event.newValue) return;
    try {
      handlePayload(JSON.parse(event.newValue));
    } catch {
      onSync('all');
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    try {
      ch?.close();
    } catch {
      // Ignore
    }
    window.removeEventListener('storage', onStorage);
  };
}

function normalizeItem(item: CatalogItem): CatalogItem {
  if (!item.previewImageUrl) return item;
  const next = toRelativeAssetUrl(item.previewImageUrl);
  return next === item.previewImageUrl ? item : { ...item, previewImageUrl: next };
}

function normalizeSiteContent(sc: SiteContent | null | undefined): SiteContent | null {
  if (!sc) return null;
  return {
    ...sc,
    heroImageUrl: toRelativeAssetUrl(sc.heroImageUrl),
    discordImageUrl: toRelativeAssetUrl(sc.discordImageUrl),
  };
}

async function apiRequest<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });
  const data = (await resp.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!resp.ok) {
    throw new Error(data?.error || `Request failed (${resp.status})`);
  }
  return data as T;
}

export interface PublicPortalPayload {
  sections: PortalSection[];
  siteContent: SiteContent | null;
  items: CatalogItem[];
  pages: CustomPage[];
  settings: SiteSettings | null;
}

let cachedPublic: PublicPortalPayload | null = null;
let inflightPublic: Promise<PublicPortalPayload> | null = null;

export async function fetchPublicPortalData(bypassCache = false): Promise<PublicPortalPayload> {
  if (!bypassCache && cachedPublic) return cachedPublic;
  if (!bypassCache && inflightPublic) return inflightPublic;

  const req = (async () => {
    const raw = await orStatic(
      apiRequest<Partial<PublicPortalPayload>>('/api/portal/public', {
        cache: bypassCache ? 'no-cache' : 'default',
      }),
      staticPortal,
    );
    const normalized: PublicPortalPayload = {
      sections: Array.isArray(raw.sections) ? raw.sections : [],
      siteContent: normalizeSiteContent(raw.siteContent),
      items: Array.isArray(raw.items) ? raw.items.map(normalizeItem) : [],
      pages: Array.isArray(raw.pages) ? raw.pages : [],
      settings: raw.settings || null,
    };
    cachedPublic = normalized;
    return normalized;
  })().finally(() => {
    if (inflightPublic === req) inflightPublic = null;
  });

  inflightPublic = req;
  return req;
}

export interface ObjectsCategoryOption {
  id: string;
  labelAr: string;
  labelEn: string;
  count: number;
}

export interface ObjectsCatalogResponse {
  items: CatalogItem[];
  total: number;
  filteredTotal: number;
  page: number;
  limit: number;
  totalPages: number;
  categories: ObjectsCategoryOption[];
}

export async function fetchObjectsCatalog(params: {
  category?: string;
  q?: string;
  page?: number;
  limit?: number;
}): Promise<ObjectsCatalogResponse> {
  const qs = new URLSearchParams();
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  qs.set('page', String(Math.max(1, Math.floor(Number(params.page) || 1))));
  qs.set('limit', String(Math.max(1, Math.min(120, Math.floor(Number(params.limit) || 48)))));

  const raw = await orStatic(
    apiRequest<ObjectsCatalogResponse>(`/api/portal/objects?${qs.toString()}`),
    () => staticObjects(params),
  );
  return {
    ...raw,
    items: Array.isArray(raw.items) ? raw.items.map(normalizeItem) : [],
    categories: Array.isArray(raw.categories) ? raw.categories : [],
  };
}

export async function fetchAdminPortalData(): Promise<{
  sections: PortalSection[];
  siteContent: SiteContent | null;
  items: CatalogItem[];
  pages: CustomPage[];
  users: TeamUser[];
  settings: SiteSettings | null;
}> {
  const raw = await apiRequest<{
    sections?: PortalSection[];
    siteContent?: SiteContent | null;
    items?: CatalogItem[];
    pages?: CustomPage[];
    users?: TeamUser[];
    settings?: SiteSettings | null;
  }>('/api/portal/admin/overview', { cache: 'no-store' });
  return {
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    siteContent: normalizeSiteContent(raw.siteContent),
    items: Array.isArray(raw.items) ? raw.items.map(normalizeItem) : [],
    pages: Array.isArray(raw.pages) ? raw.pages : [],
    users: Array.isArray(raw.users) ? raw.users : [],
    settings: raw.settings || null,
  };
}

export async function fetchAdminServerStatus(forceRefresh = false): Promise<DiscordServerStatus> {
  const base = USE_EXTERNAL_WORKER ? WORKER_SERVER_STATUS_URL : '/api/portal/admin/server-status';
  const raw = await apiRequest<DiscordServerStatus>(forceRefresh ? `${base}?refresh=1` : base, {
    cache: 'no-store',
  });
  return USE_EXTERNAL_WORKER ? (normalizeWorkerServerStatus(raw) ?? raw) : raw;
}

export async function fetchAdminDiscordDiagnostics(): Promise<DiscordEnvDiagnostics> {
  return apiRequest<DiscordEnvDiagnostics>('/api/portal/admin/discord-diagnostics', {
    cache: 'no-store',
  });
}

export async function syncAllDiscordRoles(): Promise<{
  checkedCount: number;
  updatedCount: number;
  skippedCount: number;
  botConfigured: boolean;
  guildIdConfigured: boolean;
  syncedAtMs: number;
}> {
  return apiRequest('/api/portal/admin/sync-all-roles', { method: 'POST' });
}

export async function trackItemView(id: string): Promise<void> {
  if (!id || id.startsWith('obj-')) return;
  try {
    await fetch(`/api/portal/items/${encodeURIComponent(id)}/view`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Non-fatal analytics beacon
  }
}

export async function trackItemDownload(id: string): Promise<void> {
  if (!id || id.startsWith('obj-')) return;
  try {
    await fetch(`/api/portal/items/${encodeURIComponent(id)}/download`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Non-fatal analytics beacon
  }
}

// ================= SECTIONS =================
export interface SaveSectionPayload {
  existingId?: string;
  id?: string;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
  descAr: string;
  descEn: string;
  storageType: StorageType;
  storageLabelAr: string;
  storageLabelEn: string;
  itemTemplate?: SectionTemplateId;
  formFields?: SectionFieldKey[];
  searchBoost: number;
  sortOrder: number;
  showInNav: boolean;
  isVisible: boolean;
}

export async function savePortalSection(payload: SaveSectionPayload): Promise<PortalSection> {
  const { existingId, ...body } = payload;
  const res = existingId
    ? await apiRequest<{ section: PortalSection }>(
        `/api/portal/sections/${encodeURIComponent(existingId)}`,
        { method: 'PUT', body: JSON.stringify(body) },
      )
    : await apiRequest<{ section: PortalSection }>('/api/portal/sections', {
        method: 'POST',
        body: JSON.stringify(body),
      });
  cachedPublic = null;
  emitPortalSync('content');
  return res.section;
}

export async function deletePortalSection(id: string, reassignTo?: string): Promise<void> {
  const qs = reassignTo ? `?reassignTo=${encodeURIComponent(reassignTo)}` : '';
  await apiRequest(`/api/portal/sections/${encodeURIComponent(id)}${qs}`, { method: 'DELETE' });
  cachedPublic = null;
  emitPortalSync('content');
}

// ================= SITE CONTENT =================
export async function savePortalSiteContent(
  content: Omit<SiteContent, 'updatedAtMs' | 'updatedBy'>,
): Promise<SiteContent> {
  const res = await apiRequest<{ siteContent: SiteContent }>('/api/portal/site-content', {
    method: 'PUT',
    body: JSON.stringify(content),
  });
  cachedPublic = null;
  emitPortalSync('content');
  return res.siteContent;
}

// ================= CATALOG ITEMS =================
export interface SaveItemPayload {
  existingId?: string;
  category: CategoryId;
  subType: SubTypeId;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  contentText: string;
  commandSyntax: string;
  shortcutsInput?: string;
  codeSnippet?: string;
  itemCodeId?: string;
  externalUrl: string;
  sourcePageUrl?: string;
  previewImageUrl: string;
  tagsInput: string;
  searchPriority: number;
  isPublished: boolean;
}

export async function savePortalItem(payload: SaveItemPayload): Promise<CatalogItem> {
  const { existingId, ...body } = payload;
  const res = existingId
    ? await apiRequest<{ item: CatalogItem }>(
        `/api/portal/items/${encodeURIComponent(existingId)}`,
        { method: 'PUT', body: JSON.stringify(body) },
      )
    : await apiRequest<{ item: CatalogItem }>('/api/portal/items', {
        method: 'POST',
        body: JSON.stringify(body),
      });
  cachedPublic = null;
  emitPortalSync('content');
  return normalizeItem(res.item);
}

export async function togglePortalItemPublished(
  id: string,
  isPublished: boolean,
): Promise<CatalogItem> {
  const res = await apiRequest<{ item: CatalogItem }>(
    `/api/portal/items/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify({ isPublished }) },
  );
  cachedPublic = null;
  emitPortalSync('content');
  return normalizeItem(res.item);
}

export async function deletePortalItem(id: string): Promise<void> {
  await apiRequest(`/api/portal/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
  cachedPublic = null;
  emitPortalSync('content');
}

// ================= CUSTOM PAGES =================
export interface SavePagePayload {
  existingId?: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  summaryAr?: string;
  summaryEn?: string;
  bodyAr: string;
  bodyEn: string;
  isPublished: boolean;
}

export async function savePortalPage(payload: SavePagePayload): Promise<CustomPage> {
  const { existingId, ...body } = payload;
  const res = existingId
    ? await apiRequest<{ page: CustomPage }>(
        `/api/portal/pages/${encodeURIComponent(existingId)}`,
        { method: 'PUT', body: JSON.stringify(body) },
      )
    : await apiRequest<{ page: CustomPage }>('/api/portal/pages', {
        method: 'POST',
        body: JSON.stringify(body),
      });
  cachedPublic = null;
  emitPortalSync('content');
  return res.page;
}

export async function togglePortalPagePublished(
  id: string,
  isPublished: boolean,
): Promise<CustomPage> {
  const res = await apiRequest<{ page: CustomPage }>(
    `/api/portal/pages/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify({ isPublished }) },
  );
  cachedPublic = null;
  emitPortalSync('content');
  return res.page;
}

export async function deletePortalPage(id: string): Promise<void> {
  await apiRequest(`/api/portal/pages/${encodeURIComponent(id)}`, { method: 'DELETE' });
  cachedPublic = null;
  emitPortalSync('content');
}

// ================= TEAM USERS =================
export async function preauthorizePortalUser(payload: {
  discordId: string;
  displayName: string;
  role: AppRole;
}): Promise<TeamUser> {
  const res = await apiRequest<{ user: TeamUser }>('/api/portal/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  emitPortalSync('settings');
  return res.user;
}

export async function updatePortalUserRole(
  uid: string,
  role: AppRole,
  isActive: boolean,
): Promise<TeamUser> {
  const res = await apiRequest<{ user: TeamUser }>(
    `/api/portal/users/${encodeURIComponent(uid)}`,
    { method: 'PUT', body: JSON.stringify({ role, isActive }) },
  );
  emitPortalSync('settings');
  return res.user;
}

export async function deletePortalUser(uid: string): Promise<void> {
  await apiRequest(`/api/portal/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
  emitPortalSync('settings');
}

// ================= DISCORD SETTINGS =================
export async function savePortalDiscordSettings(
  settings: Omit<SiteSettings, 'updatedAtMs' | 'updatedBy'>,
): Promise<SiteSettings> {
  const res = await apiRequest<{ settings: SiteSettings }>('/api/portal/settings/discord', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  cachedPublic = null;
  emitPortalSync('settings');
  return res.settings;
}
