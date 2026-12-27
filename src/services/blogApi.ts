import type {
  BlogAccessStatus,
  BlogCategory,
  BlogManageOverviewResponse,
  BlogPost,
  BlogPublicResponse,
  BlogSettings,
} from '../types/blog';
import { toRelativeAssetUrl } from '../config/worker';
import { orStatic, staticBlog } from './staticData';

const BLOG_CACHE_TTL_MS = 60_000;

interface TimedCache<T> {
  data: T;
  fetchedAtMs: number;
}

interface UserTimedCache<T> extends TimedCache<T> {
  userId: string;
}

let cachedPublicBlog: TimedCache<BlogPublicResponse> | null = null;
let cachedBlogAccess: UserTimedCache<BlogAccessStatus> | null = null;
let inflightPublic: Promise<BlogPublicResponse> | null = null;

export function clearBlogCache(): void {
  cachedBlogAccess = null;
}

export function invalidatePublicBlogCache(): void {
  cachedPublicBlog = null;
}

export function getCachedPublicBlog(_userId?: string | null): BlogPublicResponse | null {
  return cachedPublicBlog?.data ?? null;
}

export function getCachedBlogAccess(userId: string | null | undefined): BlogAccessStatus | null {
  if (!userId || !cachedBlogAccess || cachedBlogAccess.userId !== userId) return null;
  return cachedBlogAccess.data;
}

export function isBlogCacheFresh(_userId?: string | null): boolean {
  if (!cachedPublicBlog) return false;
  return Date.now() - cachedPublicBlog.fetchedAtMs < BLOG_CACHE_TTL_MS;
}

export function isBlogAccessFresh(userId: string | null | undefined): boolean {
  if (!userId || !cachedBlogAccess || cachedBlogAccess.userId !== userId) return false;
  return Date.now() - cachedBlogAccess.fetchedAtMs < BLOG_CACHE_TTL_MS;
}

async function blogRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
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
    throw new Error(data?.error || `Blog request failed (${resp.status})`);
  }
  return data as T;
}

function normalizePost(post: BlogPost): BlogPost {
  const next = toRelativeAssetUrl(post.coverImageUrl);
  return next === post.coverImageUrl ? post : { ...post, coverImageUrl: next };
}

export async function fetchPublicBlog(opts?: {
  userId?: string;
  force?: boolean;
}): Promise<BlogPublicResponse> {
  const force = Boolean(opts?.force);

  if (!force && cachedPublicBlog && Date.now() - cachedPublicBlog.fetchedAtMs < BLOG_CACHE_TTL_MS) {
    return cachedPublicBlog.data;
  }

  if (inflightPublic && !force) {
    return inflightPublic;
  }

  const req = (async () => {
    const raw = await orStatic(
      blogRequest<BlogPublicResponse>('/api/blog/public', {
        cache: force ? 'no-cache' : 'default',
      }),
      staticBlog,
    );
    const normalized: BlogPublicResponse = {
      ...raw,
      categories: Array.isArray(raw.categories) ? raw.categories : [],
      posts: Array.isArray(raw.posts) ? raw.posts.map(normalizePost) : [],
    };
    cachedPublicBlog = { data: normalized, fetchedAtMs: Date.now() };
    return normalized;
  })().finally(() => {
    if (inflightPublic === req) inflightPublic = null;
  });

  inflightPublic = req;
  return req;
}

export async function fetchBlogAccessStatus(opts?: {
  userId?: string;
  force?: boolean;
}): Promise<BlogAccessStatus> {
  const userId = opts?.userId || '';
  if (!userId) {
    return {
      authenticated: false,
      blogRole: null,
      canPublish: false,
      canEditAll: false,
      canManageAccess: false,
    };
  }
  if (!opts?.force && isBlogAccessFresh(userId) && cachedBlogAccess) {
    return cachedBlogAccess.data;
  }
  const status = await blogRequest<BlogAccessStatus>('/api/blog/access', { cache: 'no-store' });
  cachedBlogAccess = { userId, data: status, fetchedAtMs: Date.now() };
  return status;
}

export function prefetchBlogBundle(userId?: string | null): void {
  if (!isBlogCacheFresh()) {
    void fetchPublicBlog({ userId: userId || undefined }).catch(() => undefined);
  }
  if (userId && !isBlogAccessFresh(userId)) {
    void fetchBlogAccessStatus({ userId }).catch(() => undefined);
  }
}

export async function trackBlogPostView(slugOrId: string): Promise<void> {
  if (!slugOrId) return;
  try {
    await fetch(`/api/blog/posts/${encodeURIComponent(slugOrId)}/view`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Non-fatal analytics beacon
  }
}

export async function fetchBlogManageOverview(): Promise<BlogManageOverviewResponse> {
  const raw = await blogRequest<BlogManageOverviewResponse>('/api/blog/manage/overview', {
    cache: 'no-store',
  });
  return {
    ...raw,
    posts: Array.isArray(raw.posts) ? raw.posts.map(normalizePost) : [],
  };
}

export async function createBlogPostApi(
  payload: Omit<Partial<BlogPost>, 'tags'> & { tags?: string[] | string },
): Promise<BlogPost> {
  const res = await blogRequest<{ post: BlogPost }>('/api/blog/manage/posts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  invalidatePublicBlogCache();
  return normalizePost(res.post);
}

export async function updateBlogPostApi(
  id: string,
  payload: Omit<Partial<BlogPost>, 'tags'> & { tags?: string[] | string },
): Promise<BlogPost> {
  const res = await blogRequest<{ post: BlogPost }>(
    `/api/blog/manage/posts/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(payload) },
  );
  invalidatePublicBlogCache();
  return normalizePost(res.post);
}

export async function deleteBlogPostApi(id: string): Promise<void> {
  await blogRequest(`/api/blog/manage/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  invalidatePublicBlogCache();
}

export async function saveBlogCategoryApi(payload: {
  id?: string;
  labelAr: string;
  labelEn: string;
  sortOrder?: number;
}): Promise<BlogCategory> {
  const res = await blogRequest<{ category: BlogCategory }>('/api/blog/manage/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  invalidatePublicBlogCache();
  return res.category;
}

export async function deleteBlogCategoryApi(id: string): Promise<void> {
  await blogRequest(`/api/blog/manage/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  invalidatePublicBlogCache();
}

export async function saveBlogSettingsApi(
  payload: Partial<BlogSettings>,
): Promise<BlogSettings> {
  const res = await blogRequest<{ settings: BlogSettings }>('/api/blog/manage/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  invalidatePublicBlogCache();
  return res.settings;
}
