import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BlogAccessUser,
  BlogCategory,
  BlogPost,
  BlogPublicResponse,
  BlogRole,
  BlogSettings,
} from '../src/types/blog';
import type { AppRole } from '../src/types/portal';

const BLOG_DATA_DIR = path.resolve('data');
const BLOG_DB_FILE = path.join(BLOG_DATA_DIR, 'al-dalel-blog.json');

const VALID_APP_ROLES = new Set<AppRole>(['admin', 'editor', 'moderator', 'member']);
const VALID_BLOG_ROLES = new Set<BlogRole>(['author', 'editor', 'admin']);

export const BLOG_ROLE_RANK: Record<BlogRole, number> = {
  author: 1,
  editor: 2,
  admin: 3,
};

interface BlogDatabase {
  settings: BlogSettings;
  categories: BlogCategory[];
  posts: BlogPost[];
}

let cachedBlogDb: BlogDatabase | null = null;
let blogVersion = 1;
let cachedPublicBlog: { version: number; payload: BlogPublicResponse } | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirtyFlag = false;

function clamp(val: unknown, max: number): string {
  return String(val ?? '')
    .trim()
    .slice(0, max);
}

function sanitizeId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned || `blog-${crypto.randomBytes(4).toString('hex')}`;
}

function sanitizeSlug(raw: string, fallback: string): string {
  const base = (raw || fallback || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0600-\u06ff-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return base || `post-${crypto.randomBytes(4).toString('hex')}`;
}

export function isSafeBlogUrl(url: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 600) return false;
  if (/^\.?\/src\/assets\/images\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/.test(trimmed)) return true;
  if (
    /^\.?\/assets\/(?:interiors|vehicles|skins|maps|mods|blog)\/[a-zA-Z0-9_-]+\.(?:webp|jpg|jpeg|png)$/.test(
      trimmed,
    )
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseTags(input: unknown): string[] {
  const rawList = Array.isArray(input)
    ? input
    : String(input ?? '').split(/[,،]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of rawList) {
    const clean = clamp(t, 36);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 14) break;
  }
  return out;
}

function estimateReadingMinutes(contentAr: string, contentEn: string): number {
  const text = contentAr.length >= contentEn.length ? contentAr : contentEn;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(30, Math.ceil(words / 180)));
}

function buildSeedBlogDb(): BlogDatabase {
  const now = Date.now();
  return {
    settings: {
      titleAr: 'مدونة الدليل',
      titleEn: 'AL DALEL Blog',
      subtitleAr:
        'مقالات، شروحات عملية، وأحدث اختيارات مودات ومابات GTA San Andreas و MTA.',
      subtitleEn:
        'Practical guides, curated highlights, and the latest news for GTA San Andreas & MTA servers.',
      discordInviteUrl: '',
      allowedRoles: ['admin'],
      allowedUsers: [],
      updatedAtMs: now,
      updatedBy: 'system',
    },
    categories: [
      { id: 'news', labelAr: 'أخبار وتحديثات', labelEn: 'News & Updates', sortOrder: 1 },
      { id: 'guides', labelAr: 'شروحات وأدلة', labelEn: 'Guides & Tutorials', sortOrder: 2 },
      { id: 'mods-maps', labelAr: 'مودات ومابات', labelEn: 'Mods & Maps', sortOrder: 3 },
      { id: 'server-tips', labelAr: 'نصائح السيرفرات', labelEn: 'Server Tips', sortOrder: 4 },
    ],
    posts: [
      {
        id: 'post-welcome-guide',
        slug: 'welcome-to-al-dalel-blog',
        categoryId: 'news',
        titleAr: 'مرحباً بكم في مدونة الدليل: شروحات وتحديثات MTA في مكان واحد',
        titleEn: 'Welcome to AL DALEL Blog: MTA Guides & Updates in One Place',
        excerptAr:
          'نطلق اليوم مدونة الدليل المستقلة لنشر أحدث الشروحات، مراجعات مودات المهمات، وخرائط السيرفرات المختارة.',
        excerptEn:
          'Today we launch the standalone AL DALEL Blog featuring practical guides, mission mod spotlights, and curated multiplayer maps.',
        contentAr: `## لماذا أطلقنا مدونة الدليل؟
مع توسع مكتبة الموقع لتضم أكثر من 11,000 مجسم، ومئات الأوامر والمركبات والسكنات والانتروهات والمودات والمابات المختارة، أصبحت الحاجة كبيرة لمساحة مخصصة للمقالات والشروحات المنظمة.

## ماذا ستجد هنا؟
- شروحات مبسطة لتركيب مودات المهمات والوظائف على سيرفرات MTA.
- مقالات تعريفية بأفضل المابات وحلبات السباق والمقرات الجماعية.
- ملخصات سريعة لأوامر الإدارة واللاعبين وقواعد الحياة الواقعية.
- تحديثات مستمرة حول كل ما تتم إضافته داخل أقسام الدليل.

## انضم إلى مجتمع الديسكورد
يمكنك الانضمام إلى سيرفر الديسكورد مباشرة من الزر الموجود في أعلى الصفحة للحصول على الدعم الفني ومتابعة الإضافات الجديدة فور نشرها.`,
        contentEn: `## Why We Launched the Blog
As the portal grew beyond 11,000 objects alongside hundreds of commands, vehicles, skins, interiors, maps, and verified mods, we created a dedicated space for structured tutorials and updates.

## What You Will Find Here
- Step-by-step guides for installing mission and job scripts on MTA servers.
- Curated spotlights covering the best multiplayer maps and arenas.
- Quick references for admin commands, player tools, and roleplay standards.
- Regular updates highlighting new portal additions.

## Join Our Discord Community
Use the Discord button in the top navigation bar to jump directly into the server if you are already a member, or join for support and announcements.`,
        coverImageUrl: '/assets/maps/192447.jpg',
        tags: ['تحديثات', 'MTA', 'الدليل'],
        isPinned: true,
        isPublished: true,
        authorId: 'system',
        authorName: 'فريق الدليل',
        authorAvatarUrl: null,
        viewsCount: 0,
        readingMinutes: 2,
        createdAtMs: now - 3600_000 * 12,
        updatedAtMs: now - 3600_000 * 12,
        publishedAtMs: now - 3600_000 * 12,
      },
      {
        id: 'post-safe-mods-guide',
        slug: 'how-to-install-mta-mission-mods',
        categoryId: 'guides',
        titleAr: 'دليل تركيب مودات المهمات والوظائف بأمان على سيرفر MTA',
        titleEn: 'How to Safely Install Mission & Job Mods on Your MTA Server',
        excerptAr:
          'خطوات سريعة لفحص ملفات المودات (ZIP و meta.xml) وتركيبها وتفعيلها في السيرفر بدون أخطاء أو لاق.',
        excerptEn:
          'A practical checklist to inspect resource archives, verify meta.xml, and start mission scripts smoothly on your MTA server.',
        contentAr: `## 1. التأكد من سلامة ملف المود
قبل رفع أي مود إلى السيرفر، تأكد أن الأرشيف بصيغة ZIP ويحتوي على ملف meta.xml وملفات Lua فقط بدون أي ملفات تنفيذية غريبة. جميع المودات المضافة في قسم المودات لدينا تم فحص محتواها مسبقاً.

## 2. خطوات الرفع والتشغيل
- ارفع المجلد أو ملف ZIP داخل المسار: server/mods/deathmatch/resources/
- افتح كونسول السيرفر واكتب refresh لتحديث قائمة المودات.
- اكتب start اسم_المود لتشغيله مباشرة.

## 3. نصائح لتجنب الأخطاء
- راجع صلاحيات ACL للمودات التي تحتاج حفظ بيانات أو إدارة حسابات.
- اختبر كل مود جديد منفرداً قبل فتحه لبقية اللاعبين.`,
        contentEn: `## 1. Verify the Archive First
Before uploading any resource, confirm it is a clean ZIP archive containing meta.xml and script files with no unexpected executables. Every resource listed in our Mods tab has been pre-checked.

## 2. Upload and Start Steps
- Place the folder or ZIP inside: server/mods/deathmatch/resources/
- Open your server console and run refresh to index the new resource.
- Run start resource_name to load it immediately.

## 3. Keep Your Server Smooth
- Review ACL permissions for scripts that save player accounts or handle banking.
- Test newly installed mods individually before opening them to the public.`,
        coverImageUrl: '/assets/mods/9756.webp',
        tags: ['شروحات', 'مودات', 'meta.xml'],
        isPinned: false,
        isPublished: true,
        authorId: 'system',
        authorName: 'فريق الدليل',
        authorAvatarUrl: null,
        viewsCount: 0,
        readingMinutes: 2,
        createdAtMs: now - 3600_000 * 8,
        updatedAtMs: now - 3600_000 * 8,
        publishedAtMs: now - 3600_000 * 8,
      },
      {
        id: 'post-rp-commands-tips',
        slug: 'essential-rp-commands-reference',
        categoryId: 'server-tips',
        titleAr: 'أهم أوامر الإدارة واللاعبين التي يحتاجها كل مشرف في سيرفرات الحياة الواقعية',
        titleEn: 'Essential Admin & Player Commands Every RP Staff Member Should Know',
        excerptAr:
          'نظرة سريعة على الأوامر الأكثر استخداماً في إدارة الفاكشنات، المركبات، الرقابة، وتقليل اللاق داخل السيرفر.',
        excerptEn:
          'A quick overview of the most frequently used commands for factions, vehicles, moderation, and reducing lag in RP servers.',
        contentAr: `## أوامر التنظيم الأساسية
يضم قسم الأوامر الآن أكثر من 400 أمر مشروح بالعربية والإنجليزية للوصول السريع أثناء إدارة السيرفر.

## اختصارات يومية مهمة
- أوامر الفاكشنات: showfactions، makefaction، setfactionleader، respawnfaction.
- أوامر المركبات: fixveh، getveh، gotoveh، respawnall، apark.
- أوامر المراقبة والانضباط: recon، check، jail، unjail، warn.
- تخفيف اللاق للاعبين: seefar 250 لتقليل مدى الرؤية وتحسين الإطارات.

استخدم البحث الذكي في الصفحة الرئيسية للعثور على أي أمر ونسخه بضغطة واحدة.`,
        contentEn: `## Daily Staff Essentials
Our Commands section now includes over 400 documented commands in both Arabic and English for fast staff reference.

## High-Value Shortcuts
- Faction management: showfactions, makefaction, setfactionleader, respawnfaction.
- Vehicle tools: fixveh, getveh, gotoveh, respawnall, apark.
- Moderation: recon, check, jail, unjail, warn.
- Client performance: seefar 250 to lower render distance and boost FPS.

Use the smart search bar on the homepage anytime to find and copy a command in one click.`,
        coverImageUrl: '/assets/mods/11637.webp',
        tags: ['أوامر', 'RP', 'إدارة'],
        isPinned: false,
        isPublished: true,
        authorId: 'system',
        authorName: 'فريق الدليل',
        authorAvatarUrl: null,
        viewsCount: 0,
        readingMinutes: 2,
        createdAtMs: now - 3600_000 * 4,
        updatedAtMs: now - 3600_000 * 4,
        publishedAtMs: now - 3600_000 * 4,
      },
    ],
  };
}

function saveBlogDbSync(db: BlogDatabase): void {
  if (!fs.existsSync(BLOG_DATA_DIR)) {
    fs.mkdirSync(BLOG_DATA_DIR, { recursive: true });
  }
  const tmp = `${BLOG_DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db), 'utf8');
  fs.renameSync(tmp, BLOG_DB_FILE);
  dirtyFlag = false;
}

function markBlogDirty(persistNow = true): void {
  blogVersion += 1;
  cachedPublicBlog = null;
  dirtyFlag = true;
  if (!cachedBlogDb) return;
  if (persistNow) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    saveBlogDbSync(cachedBlogDb);
    return;
  }
  if (!saveTimer) {
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (cachedBlogDb && dirtyFlag) {
        try {
          saveBlogDbSync(cachedBlogDb);
        } catch {
          // Will flush on next mutation or graceful shutdown
        }
      }
    }, 3000);
    saveTimer.unref?.();
  }
}

export function flushPendingBlogSaveSync(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (cachedBlogDb && dirtyFlag) {
    try {
      saveBlogDbSync(cachedBlogDb);
    } catch {
      // ignore shutdown flush errors
    }
  }
}

function loadBlogDb(): BlogDatabase {
  if (cachedBlogDb) return cachedBlogDb;
  try {
    if (fs.existsSync(BLOG_DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(BLOG_DB_FILE, 'utf8')) as Partial<BlogDatabase>;
      if (parsed && parsed.settings && Array.isArray(parsed.categories) && Array.isArray(parsed.posts)) {
        cachedBlogDb = {
          settings: {
            titleAr: clamp(parsed.settings.titleAr, 80) || 'مدونة الدليل',
            titleEn: clamp(parsed.settings.titleEn, 80) || 'AL DALEL Blog',
            subtitleAr: clamp(parsed.settings.subtitleAr, 240),
            subtitleEn: clamp(parsed.settings.subtitleEn, 240),
            discordInviteUrl: isSafeBlogUrl(parsed.settings.discordInviteUrl || '')
              ? clamp(parsed.settings.discordInviteUrl, 300)
              : '',
            allowedRoles: Array.isArray(parsed.settings.allowedRoles)
              ? Array.from(
                  new Set([
                    'admin' as AppRole,
                    ...parsed.settings.allowedRoles.filter((r): r is AppRole =>
                      VALID_APP_ROLES.has(r as AppRole),
                    ),
                  ]),
                )
              : ['admin'],
            allowedUsers: Array.isArray(parsed.settings.allowedUsers)
              ? parsed.settings.allowedUsers.filter(
                  (u) =>
                    u &&
                    /^\d{15,25}$/.test(String(u.discordId || '')) &&
                    VALID_BLOG_ROLES.has(u.blogRole),
                )
              : [],
            updatedAtMs: Number(parsed.settings.updatedAtMs) || Date.now(),
            updatedBy: clamp(parsed.settings.updatedBy, 80) || 'system',
          },
          categories: parsed.categories,
          posts: parsed.posts,
        };
        return cachedBlogDb;
      }
    }
  } catch {
    // Fallback to clean seed if unreadable
  }
  cachedBlogDb = buildSeedBlogDb();
  saveBlogDbSync(cachedBlogDb);
  return cachedBlogDb;
}

/**
 * Resolves the user's independent Blog permission role.
 * - Discord server admins always retain 'admin' blog control.
 * - Individual users listed in blog settings get their exact assigned blogRole
 *   without needing elevated main-site CMS permissions.
 * - Roles listed in blog settings.allowedRoles receive 'editor' access
 *   (or 'admin' if their appRole is 'admin').
 */
export function resolveUserBlogRole(discordId: string, effectiveAppRole: AppRole): BlogRole | null {
  const db = loadBlogDb();
  if (effectiveAppRole === 'admin') return 'admin';

  const explicit = db.settings.allowedUsers.find((u) => u.discordId === discordId);
  if (explicit) return explicit.blogRole;

  if (db.settings.allowedRoles.includes(effectiveAppRole)) {
    return effectiveAppRole === 'editor' ? 'editor' : 'author';
  }
  return null;
}

export function getPublicBlogData(): BlogPublicResponse {
  const db = loadBlogDb();
  if (cachedPublicBlog && cachedPublicBlog.version === blogVersion) {
    return cachedPublicBlog.payload;
  }
  const posts = [...db.posts]
    .filter((p) => p.isPublished)
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return (b.publishedAtMs || b.updatedAtMs) - (a.publishedAtMs || a.updatedAtMs);
    });
  const categories = [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const payload: BlogPublicResponse = {
    version: blogVersion,
    settings: {
      titleAr: db.settings.titleAr,
      titleEn: db.settings.titleEn,
      subtitleAr: db.settings.subtitleAr,
      subtitleEn: db.settings.subtitleEn,
      discordInviteUrl: db.settings.discordInviteUrl,
    },
    categories,
    posts,
  };
  cachedPublicBlog = { version: blogVersion, payload };
  return payload;
}

export function getBlogManageOverview(blogRole: BlogRole) {
  const db = loadBlogDb();
  const categories = [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const posts = [...db.posts].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return b.updatedAtMs - a.updatedAtMs;
  });
  return {
    blogRole,
    settings: db.settings,
    categories,
    posts,
  };
}

export function incrementBlogPostView(slugOrId: string): boolean {
  const db = loadBlogDb();
  const target = db.posts.find((p) => (p.slug === slugOrId || p.id === slugOrId) && p.isPublished);
  if (!target) return false;
  target.viewsCount += 1;
  markBlogDirty(false);
  return true;
}

export function createBlogPost(
  input: Record<string, unknown>,
  author: { id: string; name: string; avatarUrl: string | null },
  blogRole: BlogRole,
): BlogPost {
  const db = loadBlogDb();
  const titleAr = clamp(input['titleAr'], 160);
  const titleEn = clamp(input['titleEn'], 160);
  if (!titleAr && !titleEn) {
    throw new Error('Title (Arabic or English) is required.');
  }

  const categoryId = sanitizeId(String(input['categoryId'] || db.categories[0]?.id || 'news'));
  if (!db.categories.some((c) => c.id === categoryId)) {
    throw new Error('Selected blog category does not exist.');
  }

  const coverImageUrl = clamp(input['coverImageUrl'], 600);
  if (!isSafeBlogUrl(coverImageUrl)) {
    throw new Error('Cover image URL must use https://, http://, or a valid local /assets/ path.');
  }

  const contentAr = String(input['contentAr'] ?? '').trim().slice(0, 30_000);
  const contentEn = String(input['contentEn'] ?? '').trim().slice(0, 30_000);
  if (!contentAr && !contentEn) {
    throw new Error('Post content is required.');
  }

  const now = Date.now();
  const id = `post-${now}-${crypto.randomBytes(3).toString('hex')}`;
  let slug = sanitizeSlug(String(input['slug'] || ''), titleEn || titleAr);
  if (db.posts.some((p) => p.slug === slug)) {
    slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
  }

  const isPublished = Boolean(input['isPublished']);
  const isPinned = BLOG_ROLE_RANK[blogRole] >= BLOG_ROLE_RANK.editor ? Boolean(input['isPinned']) : false;

  const post: BlogPost = {
    id,
    slug,
    categoryId,
    titleAr: titleAr || titleEn,
    titleEn: titleEn || titleAr,
    excerptAr: clamp(input['excerptAr'], 320),
    excerptEn: clamp(input['excerptEn'], 320),
    contentAr,
    contentEn,
    coverImageUrl,
    tags: parseTags(input['tags']),
    isPinned,
    isPublished,
    authorId: author.id,
    authorName: clamp(author.name, 80) || 'Author',
    authorAvatarUrl: author.avatarUrl && isSafeBlogUrl(author.avatarUrl) ? author.avatarUrl : null,
    viewsCount: 0,
    readingMinutes: estimateReadingMinutes(contentAr, contentEn),
    createdAtMs: now,
    updatedAtMs: now,
    publishedAtMs: isPublished ? now : null,
  };

  db.posts.unshift(post);
  markBlogDirty(true);
  return post;
}

export function updateBlogPost(
  id: string,
  input: Record<string, unknown>,
  actorId: string,
  blogRole: BlogRole,
): BlogPost {
  const db = loadBlogDb();
  const existing = db.posts.find((p) => p.id === id);
  if (!existing) throw new Error('Post not found.');

  if (BLOG_ROLE_RANK[blogRole] < BLOG_ROLE_RANK.editor && existing.authorId !== actorId) {
    throw new Error('FORBIDDEN_POST_OWNER');
  }

  if (input['categoryId'] !== undefined) {
    const categoryId = sanitizeId(String(input['categoryId'] || ''));
    if (!db.categories.some((c) => c.id === categoryId)) {
      throw new Error('Selected blog category does not exist.');
    }
    existing.categoryId = categoryId;
  }
  if (input['titleAr'] !== undefined) existing.titleAr = clamp(input['titleAr'], 160);
  if (input['titleEn'] !== undefined) existing.titleEn = clamp(input['titleEn'], 160);
  if (!existing.titleAr && !existing.titleEn) {
    throw new Error('Title (Arabic or English) is required.');
  }
  if (input['excerptAr'] !== undefined) existing.excerptAr = clamp(input['excerptAr'], 320);
  if (input['excerptEn'] !== undefined) existing.excerptEn = clamp(input['excerptEn'], 320);
  if (input['contentAr'] !== undefined) {
    existing.contentAr = String(input['contentAr'] ?? '').trim().slice(0, 30_000);
  }
  if (input['contentEn'] !== undefined) {
    existing.contentEn = String(input['contentEn'] ?? '').trim().slice(0, 30_000);
  }
  if (input['coverImageUrl'] !== undefined) {
    const coverImageUrl = clamp(input['coverImageUrl'], 600);
    if (!isSafeBlogUrl(coverImageUrl)) {
      throw new Error('Cover image URL must use https://, http://, or a valid local /assets/ path.');
    }
    existing.coverImageUrl = coverImageUrl;
  }
  if (input['tags'] !== undefined) existing.tags = parseTags(input['tags']);
  if (input['isPinned'] !== undefined && BLOG_ROLE_RANK[blogRole] >= BLOG_ROLE_RANK.editor) {
    existing.isPinned = Boolean(input['isPinned']);
  }
  if (input['slug'] !== undefined && clamp(input['slug'], 80)) {
    let nextSlug = sanitizeSlug(String(input['slug']), existing.slug);
    if (db.posts.some((p) => p.slug === nextSlug && p.id !== existing.id)) {
      nextSlug = `${nextSlug}-${crypto.randomBytes(2).toString('hex')}`;
    }
    existing.slug = nextSlug;
  }
  if (input['isPublished'] !== undefined) {
    const nextPub = Boolean(input['isPublished']);
    if (nextPub && !existing.isPublished && !existing.publishedAtMs) {
      existing.publishedAtMs = Date.now();
    }
    existing.isPublished = nextPub;
  }

  existing.readingMinutes = estimateReadingMinutes(existing.contentAr, existing.contentEn);
  existing.updatedAtMs = Date.now();
  markBlogDirty(true);
  return existing;
}

export function deleteBlogPost(id: string, actorId: string, blogRole: BlogRole): boolean {
  const db = loadBlogDb();
  const idx = db.posts.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  if (BLOG_ROLE_RANK[blogRole] < BLOG_ROLE_RANK.editor && db.posts[idx].authorId !== actorId) {
    throw new Error('FORBIDDEN_POST_OWNER');
  }
  db.posts.splice(idx, 1);
  markBlogDirty(true);
  return true;
}

export function upsertBlogCategory(input: Record<string, unknown>): BlogCategory {
  const db = loadBlogDb();
  const labelAr = clamp(input['labelAr'], 60);
  const labelEn = clamp(input['labelEn'], 60);
  if (!labelAr || !labelEn) throw new Error('Category Arabic and English labels are required.');
  const id = sanitizeId(String(input['id'] || labelEn));
  const sortOrder = Math.max(1, Math.min(999, Number(input['sortOrder']) || db.categories.length + 1));

  const existing = db.categories.find((c) => c.id === id);
  if (existing) {
    existing.labelAr = labelAr;
    existing.labelEn = labelEn;
    existing.sortOrder = sortOrder;
    markBlogDirty(true);
    return existing;
  }
  const cat: BlogCategory = { id, labelAr, labelEn, sortOrder };
  db.categories.push(cat);
  markBlogDirty(true);
  return cat;
}

export function deleteBlogCategory(id: string): boolean {
  const db = loadBlogDb();
  if (db.categories.length <= 1) {
    throw new Error('At least one blog category must remain.');
  }
  const idx = db.categories.findIndex((c) => c.id === id);
  if (idx === -1) return false;
  db.categories.splice(idx, 1);
  const fallbackId = db.categories[0].id;
  for (const post of db.posts) {
    if (post.categoryId === id) post.categoryId = fallbackId;
  }
  markBlogDirty(true);
  return true;
}

export function updateBlogSettings(
  input: Record<string, unknown>,
  updatedBy: string,
): BlogSettings {
  const db = loadBlogDb();
  if (input['titleAr'] !== undefined) db.settings.titleAr = clamp(input['titleAr'], 80) || db.settings.titleAr;
  if (input['titleEn'] !== undefined) db.settings.titleEn = clamp(input['titleEn'], 80) || db.settings.titleEn;
  if (input['subtitleAr'] !== undefined) db.settings.subtitleAr = clamp(input['subtitleAr'], 240);
  if (input['subtitleEn'] !== undefined) db.settings.subtitleEn = clamp(input['subtitleEn'], 240);
  if (input['discordInviteUrl'] !== undefined) {
    const invite = clamp(input['discordInviteUrl'], 300);
    if (invite && !/^https:\/\/(?:discord\.gg|discord\.com\/invite)\/[a-zA-Z0-9-]+$/i.test(invite)) {
      throw new Error('Discord invite link must look like https://discord.gg/CODE');
    }
    db.settings.discordInviteUrl = invite;
  }
  if (Array.isArray(input['allowedRoles'])) {
    const roles = input['allowedRoles'].filter((r): r is AppRole =>
      VALID_APP_ROLES.has(r as AppRole),
    );
    db.settings.allowedRoles = Array.from(new Set<AppRole>(['admin', ...roles]));
  }
  if (Array.isArray(input['allowedUsers'])) {
    const nextUsers: BlogAccessUser[] = [];
    const seen = new Set<string>();
    for (const raw of input['allowedUsers']) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const discordId = String(obj['discordId'] || '').trim();
      const blogRole = String(obj['blogRole'] || 'author') as BlogRole;
      if (!/^\d{15,25}$/.test(discordId) || !VALID_BLOG_ROLES.has(blogRole) || seen.has(discordId)) {
        continue;
      }
      seen.add(discordId);
      nextUsers.push({
        discordId,
        label: clamp(obj['label'], 64) || discordId,
        blogRole,
        addedAtMs: Number(obj['addedAtMs']) || Date.now(),
        addedBy: clamp(obj['addedBy'], 80) || updatedBy,
      });
    }
    db.settings.allowedUsers = nextUsers;
  }

  db.settings.updatedAtMs = Date.now();
  db.settings.updatedBy = updatedBy;
  markBlogDirty(true);
  return db.settings;
}
