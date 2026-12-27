import fs from 'node:fs';
import path from 'node:path';
import type { AppRole, DiscordUserProfile } from './oauthHelpers.ts';

export type CategoryId = string;
export type StorageType = 'text' | 'external_link' | 'external_image';
export type SectionTemplateId =
  | 'commands'
  | 'image_id'
  | 'skin_image_id'
  | 'file_download'
  | 'file_download_id'
  | 'custom';
export type SectionFieldKey =
  | 'title'
  | 'command'
  | 'shortcuts'
  | 'code'
  | 'itemId'
  | 'imageUrl'
  | 'downloadUrl'
  | 'description'
  | 'tags';
export type SubTypeId =
  | 'general'
  | 'intro'
  | 'client'
  | 'server'
  | 'vehicle'
  | 'weapon'
  | 'building'
  | 'interior'
  | 'skin'
  | 'map';

export interface StoredSection {
  id: string;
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
  updatedAtMs: number;
}

export interface StoredSiteContent {
  brandAr: string;
  brandEn: string;
  heroKickerAr: string;
  heroKickerEn: string;
  heroTitleAr: string;
  heroTitleEn: string;
  heroSubtitleAr: string;
  heroSubtitleEn: string;
  heroImageUrl: string;
  heroPrimaryBtnAr: string;
  heroPrimaryBtnEn: string;
  heroSearchPlaceholderAr: string;
  heroSearchPlaceholderEn: string;
  priorityNoteAr: string;
  priorityNoteEn: string;
  sectionsHeadingAr: string;
  sectionsHeadingEn: string;
  sectionsSubtitleAr: string;
  sectionsSubtitleEn: string;
  latestHeadingAr: string;
  latestHeadingEn: string;
  customPagesHeadingAr: string;
  customPagesHeadingEn: string;
  discordTitleAr: string;
  discordTitleEn: string;
  discordDescAr: string;
  discordDescEn: string;
  discordImageUrl: string;
  footerTaglineAr: string;
  footerTaglineEn: string;
  footerNoteAr: string;
  footerNoteEn: string;
  updatedBy: string;
  updatedAtMs: number;
}

export interface StoredCatalogItem {
  id: string;
  category: CategoryId;
  subType: SubTypeId;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  contentText: string;
  commandSyntax: string;
  shortcuts?: string[];
  codeSnippet?: string;
  itemCodeId?: string;
  externalUrl: string;
  sourcePageUrl?: string;
  previewImageUrl: string;
  tags: string[];
  searchPriority: number;
  isPublished: boolean;
  authorId: string;
  authorName: string;
  viewsCount: number;
  downloadsCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoredCustomPage {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  coverImageUrl: string;
  isPublished: boolean;
  showInNav: boolean;
  authorId: string;
  authorName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoredTeamUser {
  uid: string;
  displayName: string;
  discordId: string;
  discordUsername: string;
  avatarUrl: string;
  role: AppRole;
  manualRoleOverride: AppRole | null;
  isActive: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoredSiteSettings {
  guildInviteUrl: string;
  serverNameAr: string;
  serverNameEn: string;
  guildId: string;
  adminRoleId?: string;
  editorRoleId?: string;
  modRoleId?: string;
  adminRoleLabel: string;
  editorRoleLabel: string;
  modRoleLabel: string;
  updatedBy: string;
  updatedAtMs: number;
}

interface PortalDatabase {
  sections: StoredSection[];
  siteContent: StoredSiteContent;
  items: StoredCatalogItem[];
  pages: StoredCustomPage[];
  users: StoredTeamUser[];
  settings: StoredSiteSettings;
}

const VALID_STORAGE_TYPES = new Set<StorageType>(['text', 'external_link', 'external_image']);
const VALID_TEMPLATES = new Set<SectionTemplateId>([
  'commands',
  'image_id',
  'skin_image_id',
  'file_download',
  'file_download_id',
  'custom',
]);
const VALID_FORM_FIELDS = new Set<SectionFieldKey>([
  'title',
  'command',
  'shortcuts',
  'code',
  'itemId',
  'imageUrl',
  'downloadUrl',
  'description',
  'tags',
]);
const VALID_SUBTYPES = new Set<SubTypeId>([
  'general',
  'intro',
  'client',
  'server',
  'vehicle',
  'weapon',
  'building',
  'interior',
  'skin',
  'map',
]);
const VALID_ROLES = new Set<AppRole>(['admin', 'editor', 'moderator', 'member']);

function inferSectionTemplate(sec: {
  id: string;
  storageType: StorageType;
  itemTemplate?: SectionTemplateId;
  formFields?: SectionFieldKey[];
}): { itemTemplate: SectionTemplateId; formFields: SectionFieldKey[] } {
  if (
    sec.itemTemplate &&
    VALID_TEMPLATES.has(sec.itemTemplate) &&
    Array.isArray(sec.formFields) &&
    sec.formFields.length > 0
  ) {
    return {
      itemTemplate: sec.itemTemplate,
      formFields: sec.formFields.filter((f): f is SectionFieldKey => VALID_FORM_FIELDS.has(f)),
    };
  }
  if (sec.storageType === 'text' || sec.id === 'commands') {
    return { itemTemplate: 'commands', formFields: ['command', 'shortcuts', 'description', 'code', 'tags'] };
  }
  if (sec.id === 'skins') {
    return { itemTemplate: 'skin_image_id', formFields: ['imageUrl', 'itemId'] };
  }
  if (sec.storageType === 'external_image' || sec.id === 'images') {
    return { itemTemplate: 'image_id', formFields: ['imageUrl', 'itemId'] };
  }
  return {
    itemTemplate: 'file_download',
    formFields: ['title', 'imageUrl', 'downloadUrl', 'description', 'tags'],
  };
}

function sanitizeFormFields(value: unknown, fallback: SectionFieldKey[]): SectionFieldKey[] {
  if (!Array.isArray(value)) return fallback;
  const cleaned = Array.from(
    new Set(
      value
        .map((v) => String(v || '').trim() as SectionFieldKey)
        .filter((f) => VALID_FORM_FIELDS.has(f)),
    ),
  );
  return cleaned.length > 0 ? cleaned : fallback;
}

const DATA_DIR = path.resolve('data');
const DB_PATH = path.join(DATA_DIR, 'al-dalel-db.json');

const HERO_IMG = '/assets/hero.webp';
const INTRO_IMG = '/assets/discord-banner.webp';

function defaultSections(now: number): StoredSection[] {
  return [
    {
      id: 'commands',
      labelAr: 'الأوامر',
      labelEn: 'Commands',
      shortAr: 'الأوامر',
      shortEn: 'Commands',
      descAr: 'أوامر MTA وسكربتات Lua ودوال السيرفر والكلينت جاهزة للنسخ المباشر.',
      descEn: 'MTA commands, Lua snippets, and client/server functions ready to copy.',
      storageType: 'text',
      storageLabelAr: 'نصوص داخل الموقع',
      storageLabelEn: 'Stored as text',
      itemTemplate: 'commands',
      formFields: ['command', 'shortcuts', 'description', 'code', 'tags'],
      searchBoost: 25,
      sortOrder: 1,
      showInNav: true,
      isVisible: true,
      updatedAtMs: now,
    },
    {
      id: 'mods',
      labelAr: 'المودات',
      labelEn: 'Mods',
      shortAr: 'المودات',
      shortEn: 'Mods',
      descAr: 'مودات مركبات وأنظمة وملفات تحسين الأداء عبر روابط تحميل خارجية مباشرة.',
      descEn: 'Vehicle packs, gameplay resources, and performance mods via direct external links.',
      storageType: 'external_link',
      storageLabelAr: 'روابط تحميل خارجية',
      storageLabelEn: 'External download links',
      itemTemplate: 'file_download',
      formFields: ['title', 'imageUrl', 'downloadUrl', 'description', 'tags'],
      searchBoost: 0,
      sortOrder: 2,
      showInNav: true,
      isVisible: true,
      updatedAtMs: now,
    },
    {
      id: 'objects',
      labelAr: 'الأبجكتات',
      labelEn: 'Objects',
      shortAr: 'الأبجكتات',
      shortEn: 'Objects',
      descAr: 'مجسمات وأبجكتات GTA SA وMTA مع صورة ورقم الأيدي (ID) جاهز للنسخ.',
      descEn: 'GTA SA & MTA object models with preview images and copyable IDs.',
      storageType: 'external_image',
      storageLabelAr: 'صور وأرقام ID',
      storageLabelEn: 'Images & IDs',
      itemTemplate: 'image_id',
      formFields: ['imageUrl', 'itemId', 'shortcuts'],
      searchBoost: 0,
      sortOrder: 3,
      showInNav: true,
      isVisible: true,
      updatedAtMs: now,
    },
    {
      id: 'images',
      labelAr: 'انترو',
      labelEn: 'Intros',
      shortAr: 'انترو',
      shortEn: 'Intros',
      descAr: 'خلفيات شاشات الدخول وصور الانتروهات وواجهات السيرفرات بجودة عالية.',
      descEn: 'Login backgrounds, server intro visuals, and HUD graphics loaded from external hosts.',
      storageType: 'external_image',
      storageLabelAr: 'روابط صور خارجية',
      storageLabelEn: 'External image links',
      itemTemplate: 'image_id',
      formFields: ['imageUrl', 'itemId', 'shortcuts'],
      searchBoost: 18,
      sortOrder: 4,
      showInNav: true,
      isVisible: true,
      updatedAtMs: now,
    },
    {
      id: 'skins',
      labelAr: 'الاسكنات',
      labelEn: 'Skins',
      shortAr: 'الاسكنات',
      shortEn: 'Skins',
      descAr: 'شخصيات وملابس وعصابات ورجال أمن مخصصة لسيرفرات Roleplay وGang War.',
      descEn: 'Custom character models for roleplay, street gangs, and law enforcement servers.',
      storageType: 'external_image',
      storageLabelAr: 'صورة قابلة للتحميل',
      storageLabelEn: 'Downloadable image',
      itemTemplate: 'skin_image_id',
      formFields: ['imageUrl', 'itemId', 'shortcuts'],
      searchBoost: 0,
      sortOrder: 5,
      showInNav: true,
      isVisible: true,
      updatedAtMs: now,
    },
    {
      id: 'maps',
      labelAr: 'المابات',
      labelEn: 'Maps',
      shortAr: 'المابات',
      shortEn: 'Maps',
      descAr: 'خرائط حصرية لمقرات السيرفر والسباقات والساحات والمناطق الداخلية.',
      descEn: 'Exclusive headquarters, stunt arenas, race tracks, and interior map files.',
      storageType: 'external_link',
      storageLabelAr: 'روابط تحميل خارجية',
      storageLabelEn: 'External download links',
      itemTemplate: 'file_download',
      formFields: ['title', 'imageUrl', 'downloadUrl', 'description', 'tags'],
      searchBoost: 0,
      sortOrder: 6,
      showInNav: true,
      isVisible: true,
      updatedAtMs: now,
    },
    {
      id: 'vehicles',
      labelAr: 'السيارات',
      labelEn: 'Vehicles',
      shortAr: 'السيارات',
      shortEn: 'Vehicles',
      descAr: 'صور السيارات والمركبات مع رقم الأيدي (ID) جاهز للنسخ.',
      descEn: 'Vehicle images with copyable model IDs.',
      storageType: 'external_image',
      storageLabelAr: 'روابط صور خارجية',
      storageLabelEn: 'External image links',
      itemTemplate: 'image_id',
      formFields: ['imageUrl', 'itemId', 'shortcuts'],
      searchBoost: 12,
      sortOrder: 7,
      showInNav: true,
      isVisible: true,
      updatedAtMs: now,
    },
  ];
}

function defaultSiteContent(now: number): StoredSiteContent {
  return {
    brandAr: 'الدليل',
    brandEn: 'AL DALEL',
    heroKickerAr: 'المرجع العربي والإنجليزي · GTA San Andreas & MTA',
    heroKickerEn: 'Bilingual Reference · GTA San Andreas & MTA',
    heroTitleAr: 'كل ما تحتاجه لتطوير ولعب MTA في دليل واحد',
    heroTitleEn: 'Everything you need for MTA in one reference guide',
    heroSubtitleAr:
      'أوامر نصية محفوظة داخل الموقع مع بحث فوري بأولوية الأوامر وصور الانتروهات، بالإضافة إلى مودات وأبجكتات واسكنات ومابات عبر روابط خارجية مباشرة.',
    heroSubtitleEn:
      'Text commands stored inside the portal with priority smart search for commands and intro images, paired with mods, objects, skins, and maps via direct external links.',
    heroImageUrl: HERO_IMG,
    heroPrimaryBtnAr: 'تصفح الأوامر',
    heroPrimaryBtnEn: 'Browse Commands',
    heroSearchPlaceholderAr: 'ابحث عن أمر، صورة انترو، مود، سكن أو ماب...',
    heroSearchPlaceholderEn: 'Search commands, intro images, mods, skins, or maps...',
    priorityNoteAr: 'أولوية البحث تلقائياً للأوامر وصور الانتروهات الأكثر طلباً من اللاعبين',
    priorityNoteEn: 'Smart search automatically prioritizes commands and intro images',
    sectionsHeadingAr: 'أقسام الدليل الرئيسية',
    sectionsHeadingEn: 'Portal Sections',
    sectionsSubtitleAr:
      'الأوامر محفوظة كنصوص للنسخ والبحث السريع، بينما الملفات والصور مرتبطة بروابط خارجية مباشرة لتوفير المساحة.',
    sectionsSubtitleEn:
      'Commands are stored as text for instant copy and search. Files and images link externally to keep hosting lightweight.',
    latestHeadingAr: 'الأحدث والأكثر استخداماً',
    latestHeadingEn: 'Featured & Most Used',
    customPagesHeadingAr: 'صفحات وأدلة إضافية',
    customPagesHeadingEn: 'Custom Guides & Pages',
    discordTitleAr: 'ربط الهوية والصلاحيات مع Discord',
    discordTitleEn: 'Discord Identity & Role Sync',
    discordDescAr:
      'سجّل الدخول عبر Discord OAuth2 لمزامنة المعرّف والاسم والصورة والأدوار داخل سيرفر الديسكورد تلقائياً.',
    discordDescEn:
      'Sign in with Discord OAuth2 to fetch your User ID, username, avatar, and automatically map server roles.',
    discordImageUrl: INTRO_IMG,
    footerTaglineAr: 'الدليل - AL DALEL · مرجع مجتمع GTA San Andreas - MTA',
    footerTaglineEn: 'AL DALEL · GTA San Andreas & MTA Community Reference',
    footerNoteAr:
      'جميع الملفات والصور تُستضاف عبر روابط خارجية مثل Discord CDN وImgur وGoogle Drive.',
    footerNoteEn:
      'All files and images are served from external hosts such as Discord CDN, Imgur, and Google Drive.',
    updatedBy: 'system',
    updatedAtMs: now,
  };
}

function createInitialDatabase(): PortalDatabase {
  const now = Date.now();

  return {
    sections: defaultSections(now),
    siteContent: defaultSiteContent(now),
    items: [],
    pages: [],
    users: [],
    settings: {
      guildInviteUrl: '',
      serverNameAr: 'سيرفر الدليل - MTA',
      serverNameEn: 'AL DALEL MTA Server',
      guildId: (process.env['DISCORD_GUILD_ID'] || '').trim(),
      adminRoleLabel: 'Admin / مدير',
      editorRoleLabel: 'Editor / محرر',
      modRoleLabel: 'Moderator / مشرف',
      updatedBy: 'system',
      updatedAtMs: now,
    },
  };
}

let cachedDb: PortalDatabase | null = null;
let cachedItemMap: Map<string, StoredCatalogItem> | null = null;
let cachedPublicPayload: {
  version: number;
  data: {
    sections: StoredSection[];
    siteContent: StoredSiteContent;
    items: StoredCatalogItem[];
    pages: StoredCustomPage[];
    settings: StoredSiteSettings;
  };
} | null = null;
let dataVersion = 1;
let pendingSaveTimer: NodeJS.Timeout | null = null;
let pendingWriteInFlight = false;
let pendingWriteQueued = false;

export function getDataVersion(): number {
  return dataVersion;
}

function invalidateDerivedCaches(): void {
  dataVersion += 1;
  cachedPublicPayload = null;
  cachedItemMap = null;
}

function getItemMap(db: PortalDatabase): Map<string, StoredCatalogItem> {
  if (!cachedItemMap) {
    cachedItemMap = new Map(db.items.map((item) => [item.id, item]));
  }
  return cachedItemMap;
}

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadDb(): PortalDatabase {
  if (cachedDb) return cachedDb;
  ensureDir();
  const now = Date.now();
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PortalDatabase>;
      if (parsed && Array.isArray(parsed.items) && Array.isArray(parsed.pages)) {
        const rawSections =
          Array.isArray(parsed.sections) && parsed.sections.length > 0
            ? parsed.sections
            : defaultSections(now);
        const normalizedSections: StoredSection[] = rawSections.map((s) => {
          const inferred = inferSectionTemplate(s);
          return {
            ...s,
            itemTemplate: inferred.itemTemplate,
            formFields: inferred.formFields,
          };
        });
        const merged: PortalDatabase = {
          sections: normalizedSections,
          siteContent: {
            ...defaultSiteContent(now),
            ...(parsed.siteContent || {}),
          },
          items: parsed.items.map((item) => ({
            ...item,
            codeSnippet: item.codeSnippet || '',
            itemCodeId: item.itemCodeId || '',
          })),
          pages: parsed.pages,
          users: Array.isArray(parsed.users) ? parsed.users : [],
          settings: parsed.settings || createInitialDatabase().settings,
        };
        cachedDb = merged;
        return cachedDb;
      }
    }
  } catch (err) {
    console.error('Failed to read portal database, initializing fresh store:', err);
  }
  const initial = createInitialDatabase();
  cachedDb = initial;
  saveDb(initial);
  return initial;
}

function saveDb(db: PortalDatabase): void {
  ensureDir();
  if (pendingSaveTimer) {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = null;
  }
  pendingWriteQueued = false;
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
  invalidateDerivedCaches();
}

async function flushAsyncWrite(db: PortalDatabase): Promise<void> {
  if (pendingWriteInFlight) {
    pendingWriteQueued = true;
    return;
  }
  pendingWriteInFlight = true;
  try {
    ensureDir();
    const tmpPath = `${DB_PATH}.tmp`;
    await fs.promises.writeFile(tmpPath, JSON.stringify(db), 'utf8');
    await fs.promises.rename(tmpPath, DB_PATH);
  } catch (err) {
    console.error('Deferred portal DB save failed:', err);
  } finally {
    pendingWriteInFlight = false;
    if (pendingWriteQueued && cachedDb) {
      pendingWriteQueued = false;
      void flushAsyncWrite(cachedDb);
    }
  }
}

function scheduleSaveDb(db: PortalDatabase): void {
  if (pendingSaveTimer) return;
  pendingSaveTimer = setTimeout(() => {
    pendingSaveTimer = null;
    void flushAsyncWrite(db);
  }, 3000);
}

export function flushPendingSaveSync(): void {
  if (pendingSaveTimer && cachedDb) {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = null;
    try {
      ensureDir();
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(cachedDb), 'utf8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      console.error('Failed to flush pending DB write on shutdown:', err);
    }
  }
}

export function sanitizeId(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return cleaned || `entry-${Date.now()}`;
}

export function sanitizeSlug(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return cleaned || `page-${Date.now()}`;
}

export function isSafeUrl(url: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 600) return false;
  if (/^\/src\/assets\/images\/[a-zA-Z0-9_-]+\.jpg$/.test(trimmed)) return true;
  if (/^\/assets\/(?:interiors|vehicles|skins|maps|mods)\/[a-zA-Z0-9_-]+\.(?:webp|jpg|jpeg|png)$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function clamp(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function sanitizeTags(value: unknown): string[] {
  const rawList = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,،]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const clean = clamp(String(item), 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 14) break;
  }
  return out;
}

function sortedSections(sections: StoredSection[]): StoredSection[] {
  return [...sections].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getPublicData() {
  const db = loadDb();
  if (cachedPublicPayload && cachedPublicPayload.version === dataVersion) {
    return cachedPublicPayload.data;
  }
  const visibleSections = sortedSections(db.sections).filter((s) => s.isVisible);
  const visibleIds = new Set(visibleSections.map((s) => s.id));
  const data = {
    sections: visibleSections,
    siteContent: db.siteContent,
    items: db.items.filter((i) => i.isPublished && visibleIds.has(i.category)),
    pages: db.pages.filter((p) => p.isPublished),
    settings: db.settings,
  };
  cachedPublicPayload = { version: dataVersion, data };
  return data;
}

export function getPublicItemById(id: string): StoredCatalogItem | null {
  const db = loadDb();
  const item = getItemMap(db).get(id);
  return item && item.isPublished ? item : null;
}

export function getAdminData(includeUsers: boolean) {
  const db = loadDb();
  return {
    sections: sortedSections(db.sections),
    siteContent: db.siteContent,
    items: db.items,
    pages: db.pages,
    users: includeUsers ? db.users : [],
    settings: db.settings,
  };
}

// ================= SECTIONS CRUD =================
export function createSection(input: Record<string, unknown>): StoredSection {
  const db = loadDb();
  const labelAr = clamp(input['labelAr'], 80);
  const labelEn = clamp(input['labelEn'], 80);
  if (!labelAr && !labelEn) throw new Error('Section name is required');

  const rawId = clamp(input['id'], 40) || labelEn || `sec-${Date.now()}`;
  const id = sanitizeId(rawId);
  if (db.sections.some((s) => s.id === id)) {
    throw new Error('A section with this ID already exists');
  }

  const storageType = (String(input['storageType'] || 'external_link') as StorageType);
  if (!VALID_STORAGE_TYPES.has(storageType)) throw new Error('Invalid storage type');

  const maxOrder = db.sections.reduce((m, s) => Math.max(m, s.sortOrder), 0);
  const rawTemplate = String(input['itemTemplate'] || '') as SectionTemplateId;
  const inferred = inferSectionTemplate({
    id,
    storageType,
    itemTemplate: VALID_TEMPLATES.has(rawTemplate) ? rawTemplate : undefined,
    formFields: Array.isArray(input['formFields'])
      ? (input['formFields'] as SectionFieldKey[])
      : undefined,
  });
  const formFields = sanitizeFormFields(input['formFields'], inferred.formFields);

  const section: StoredSection = {
    id,
    labelAr: labelAr || labelEn,
    labelEn: labelEn || labelAr,
    shortAr: clamp(input['shortAr'], 40) || labelAr || labelEn,
    shortEn: clamp(input['shortEn'], 40) || labelEn || labelAr,
    descAr: clamp(input['descAr'], 300),
    descEn: clamp(input['descEn'], 300),
    storageType,
    storageLabelAr:
      clamp(input['storageLabelAr'], 80) ||
      (storageType === 'text'
        ? 'نصوص داخل الموقع'
        : storageType === 'external_image'
          ? 'روابط صور خارجية'
          : 'روابط تحميل خارجية'),
    storageLabelEn:
      clamp(input['storageLabelEn'], 80) ||
      (storageType === 'text'
        ? 'Stored as text'
        : storageType === 'external_image'
          ? 'External image links'
          : 'External download links'),
    itemTemplate: inferred.itemTemplate,
    formFields,
    searchBoost: Math.max(0, Math.min(50, Math.round(Number(input['searchBoost']) || 0))),
    sortOrder: Number.isFinite(Number(input['sortOrder']))
      ? Math.max(0, Math.round(Number(input['sortOrder'])))
      : maxOrder + 1,
    showInNav: input['showInNav'] !== false,
    isVisible: input['isVisible'] !== false,
    updatedAtMs: Date.now(),
  };

  db.sections.push(section);
  saveDb(db);
  return section;
}

export function updateSection(id: string, input: Record<string, unknown>): StoredSection | null {
  const db = loadDb();
  const sec = db.sections.find((s) => s.id === id);
  if (!sec) return null;

  const prevLabelAr = sec.labelAr;
  const prevLabelEn = sec.labelEn;
  if (input['labelAr'] !== undefined) sec.labelAr = clamp(input['labelAr'], 80) || sec.labelAr;
  if (input['labelEn'] !== undefined) sec.labelEn = clamp(input['labelEn'], 80) || sec.labelEn;
  if (input['shortAr'] !== undefined) {
    sec.shortAr = clamp(input['shortAr'], 40) || sec.labelAr;
  } else if (sec.shortAr === prevLabelAr) {
    sec.shortAr = sec.labelAr;
  }
  if (input['shortEn'] !== undefined) {
    sec.shortEn = clamp(input['shortEn'], 40) || sec.labelEn;
  } else if (sec.shortEn === prevLabelEn) {
    sec.shortEn = sec.labelEn;
  }
  if (input['descAr'] !== undefined) sec.descAr = clamp(input['descAr'], 300);
  if (input['descEn'] !== undefined) sec.descEn = clamp(input['descEn'], 300);
  if (input['storageType'] !== undefined) {
    const st = String(input['storageType']) as StorageType;
    if (!VALID_STORAGE_TYPES.has(st)) throw new Error('Invalid storage type');
    sec.storageType = st;
  }
  if (input['storageLabelAr'] !== undefined) {
    sec.storageLabelAr = clamp(input['storageLabelAr'], 80) || sec.storageLabelAr;
  }
  if (input['storageLabelEn'] !== undefined) {
    sec.storageLabelEn = clamp(input['storageLabelEn'], 80) || sec.storageLabelEn;
  }
  if (input['itemTemplate'] !== undefined) {
    const tpl = String(input['itemTemplate']) as SectionTemplateId;
    if (VALID_TEMPLATES.has(tpl)) sec.itemTemplate = tpl;
  }
  if (input['formFields'] !== undefined) {
    const current = inferSectionTemplate(sec).formFields;
    sec.formFields = sanitizeFormFields(input['formFields'], current);
  }
  if (input['searchBoost'] !== undefined) {
    sec.searchBoost = Math.max(0, Math.min(50, Math.round(Number(input['searchBoost']) || 0)));
  }
  if (input['sortOrder'] !== undefined) {
    sec.sortOrder = Math.max(0, Math.round(Number(input['sortOrder']) || 0));
  }
  if (typeof input['showInNav'] === 'boolean') sec.showInNav = input['showInNav'];
  if (typeof input['isVisible'] === 'boolean') sec.isVisible = input['isVisible'];
  sec.updatedAtMs = Date.now();
  saveDb(db);
  return sec;
}

export function deleteSection(id: string, reassignTo?: string): { ok: boolean; error?: string } {
  const db = loadDb();
  const idx = db.sections.findIndex((s) => s.id === id);
  if (idx === -1) return { ok: false, error: 'Section not found' };
  if (db.sections.length <= 1) {
    return { ok: false, error: 'Cannot delete the last remaining section' };
  }

  const linkedItems = db.items.filter((i) => i.category === id);
  if (linkedItems.length > 0) {
    if (reassignTo && db.sections.some((s) => s.id === reassignTo && s.id !== id)) {
      for (const item of linkedItems) {
        item.category = reassignTo;
        item.updatedAtMs = Date.now();
      }
    } else {
      return {
        ok: false,
        error: `This section still contains ${linkedItems.length} items. Move or delete them first.`,
      };
    }
  }

  db.sections.splice(idx, 1);
  saveDb(db);
  return { ok: true };
}

// ================= SITE CONTENT CRUD =================
export function updateSiteContent(
  input: Record<string, unknown>,
  updatedBy: string,
): StoredSiteContent {
  const db = loadDb();
  const cur = db.siteContent;

  const heroImageUrl =
    input['heroImageUrl'] !== undefined ? clamp(input['heroImageUrl'], 600) : cur.heroImageUrl;
  const discordImageUrl =
    input['discordImageUrl'] !== undefined
      ? clamp(input['discordImageUrl'], 600)
      : cur.discordImageUrl;

  if (!isSafeUrl(heroImageUrl) || !isSafeUrl(discordImageUrl)) {
    throw new Error('Only http://, https://, or bundled image URLs are allowed');
  }

  const str = (key: keyof StoredSiteContent, max: number) =>
    input[key] !== undefined ? clamp(input[key], max) : String(cur[key] ?? '');

  db.siteContent = {
    brandAr: str('brandAr', 60) || cur.brandAr,
    brandEn: str('brandEn', 60) || cur.brandEn,
    heroKickerAr: str('heroKickerAr', 140),
    heroKickerEn: str('heroKickerEn', 140),
    heroTitleAr: str('heroTitleAr', 180) || cur.heroTitleAr,
    heroTitleEn: str('heroTitleEn', 180) || cur.heroTitleEn,
    heroSubtitleAr: str('heroSubtitleAr', 450),
    heroSubtitleEn: str('heroSubtitleEn', 450),
    heroImageUrl,
    heroPrimaryBtnAr: str('heroPrimaryBtnAr', 60) || cur.heroPrimaryBtnAr,
    heroPrimaryBtnEn: str('heroPrimaryBtnEn', 60) || cur.heroPrimaryBtnEn,
    heroSearchPlaceholderAr: str('heroSearchPlaceholderAr', 140),
    heroSearchPlaceholderEn: str('heroSearchPlaceholderEn', 140),
    priorityNoteAr: str('priorityNoteAr', 180),
    priorityNoteEn: str('priorityNoteEn', 180),
    sectionsHeadingAr: str('sectionsHeadingAr', 120),
    sectionsHeadingEn: str('sectionsHeadingEn', 120),
    sectionsSubtitleAr: str('sectionsSubtitleAr', 320),
    sectionsSubtitleEn: str('sectionsSubtitleEn', 320),
    latestHeadingAr: str('latestHeadingAr', 120),
    latestHeadingEn: str('latestHeadingEn', 120),
    customPagesHeadingAr: str('customPagesHeadingAr', 120),
    customPagesHeadingEn: str('customPagesHeadingEn', 120),
    discordTitleAr: str('discordTitleAr', 140),
    discordTitleEn: str('discordTitleEn', 140),
    discordDescAr: str('discordDescAr', 360),
    discordDescEn: str('discordDescEn', 360),
    discordImageUrl,
    footerTaglineAr: str('footerTaglineAr', 180),
    footerTaglineEn: str('footerTaglineEn', 180),
    footerNoteAr: str('footerNoteAr', 300),
    footerNoteEn: str('footerNoteEn', 300),
    updatedBy: clamp(updatedBy, 128),
    updatedAtMs: Date.now(),
  };

  saveDb(db);
  return db.siteContent;
}

// ================= DISCORD USERS & ROLES =================
export function recordDiscordUserAndResolveRole(
  profile: DiscordUserProfile,
  opts?: { leftGuild?: boolean },
): {
  effectiveRole: AppRole;
  isActive: boolean;
} {
  const db = loadDb();
  const now = Date.now();
  const existing = db.users.find((u) => u.discordId === profile.id);

  const adminIdsEnv = (process.env['DISCORD_ADMIN_USER_IDS'] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const isEnvAdmin = adminIdsEnv.includes(profile.id);

  let effectiveRole: AppRole = profile.mappedRole;
  if (isEnvAdmin) {
    effectiveRole = 'admin';
  } else if (opts?.leftGuild) {
    // Discord confirmed the user is no longer in the server
    effectiveRole = 'member';
  } else if (profile.guildRoleSynced) {
    effectiveRole =
      profile.mappedRole !== 'member'
        ? profile.mappedRole
        : existing?.manualRoleOverride || 'member';
  } else if (existing?.manualRoleOverride) {
    effectiveRole = existing.manualRoleOverride;
  }

  if (!existing) {
    db.users.push({
      uid: profile.id,
      displayName: clamp(profile.globalName || profile.username, 100) || 'Discord User',
      discordId: profile.id,
      discordUsername: clamp(profile.username, 80),
      avatarUrl: isSafeUrl(profile.avatarUrl || '') ? clamp(profile.avatarUrl || '', 600) : '',
      role: effectiveRole,
      manualRoleOverride: null,
      isActive: true,
      createdAtMs: now,
      updatedAtMs: now,
    });
    saveDb(db);
    return { effectiveRole, isActive: true };
  }

  const nextDisplayName =
    clamp(profile.globalName || profile.username, 100) || existing.displayName;
  const nextUsername = clamp(profile.username, 80) || existing.discordUsername;
  const nextAvatarUrl =
    profile.avatarUrl && isSafeUrl(profile.avatarUrl)
      ? clamp(profile.avatarUrl, 600)
      : existing.avatarUrl;

  const changed =
    existing.displayName !== nextDisplayName ||
    existing.discordUsername !== nextUsername ||
    existing.avatarUrl !== nextAvatarUrl ||
    existing.role !== effectiveRole;

  if (changed) {
    existing.displayName = nextDisplayName;
    existing.discordUsername = nextUsername;
    existing.avatarUrl = nextAvatarUrl;
    existing.role = effectiveRole;
    existing.updatedAtMs = now;
    saveDb(db);
  }
  return { effectiveRole, isActive: existing.isActive };
}

export function preauthorizeDiscordUser(
  discordId: string,
  displayName: string,
  role: AppRole,
): StoredTeamUser {
  const cleanId = discordId.replace(/[^0-9]/g, '').slice(0, 32);
  if (!cleanId || cleanId.length < 5) {
    throw new Error('Please enter a valid numeric Discord User ID');
  }
  if (!VALID_ROLES.has(role)) throw new Error('Invalid role');

  const db = loadDb();
  const now = Date.now();
  const existing = db.users.find((u) => u.discordId === cleanId);
  if (existing) {
    existing.role = role;
    existing.manualRoleOverride = role;
    existing.isActive = true;
    if (displayName.trim()) existing.displayName = clamp(displayName, 100);
    existing.updatedAtMs = now;
    saveDb(db);
    return existing;
  }

  const created: StoredTeamUser = {
    uid: cleanId,
    displayName: clamp(displayName, 100) || `User ${cleanId.slice(-4)}`,
    discordId: cleanId,
    discordUsername: 'pending',
    avatarUrl: '',
    role,
    manualRoleOverride: role,
    isActive: true,
    createdAtMs: now,
    updatedAtMs: now,
  };
  db.users.push(created);
  saveDb(db);
  return created;
}

export function getEffectiveUserRole(
  discordId: string,
  fallback: AppRole,
): { role: AppRole; isActive: boolean } {
  const db = loadDb();
  const user = db.users.find((u) => u.discordId === discordId);
  if (!user) return { role: fallback, isActive: true };
  return { role: user.role, isActive: user.isActive };
}

export function deleteTeamUser(uid: string, actorDiscordId: string): boolean {
  const db = loadDb();
  if (uid === actorDiscordId) return false;
  const idx = db.users.findIndex((u) => u.uid === uid || u.discordId === uid);
  if (idx === -1) return false;
  db.users.splice(idx, 1);
  saveDb(db);
  return true;
}

// ================= CATALOG ITEMS CRUD =================
export function createCatalogItem(
  input: Record<string, unknown>,
  author: DiscordUserProfile,
): StoredCatalogItem {
  const db = loadDb();
  const category = sanitizeId(String(input['category'] || 'commands'));
  if (!db.sections.some((s) => s.id === category)) {
    throw new Error('Selected section does not exist');
  }
  const subType = String(input['subType'] || 'general') as SubTypeId;
  if (!VALID_SUBTYPES.has(subType)) throw new Error('Invalid subType');

  const externalUrl = clamp(input['externalUrl'], 600);
  const sourcePageUrl = clamp(input['sourcePageUrl'], 600);
  const previewImageUrl = clamp(input['previewImageUrl'], 600);
  if (!isSafeUrl(externalUrl) || !isSafeUrl(sourcePageUrl) || !isSafeUrl(previewImageUrl)) {
    throw new Error('Only http://, https://, or bundled image URLs are allowed');
  }

  const titleAr = clamp(input['titleAr'], 140);
  const titleEn = clamp(input['titleEn'], 140);
  const summaryAr = clamp(input['summaryAr'], 400);
  const summaryEn = clamp(input['summaryEn'], 400);
  const contentText = clamp(input['contentText'], 4000);
  const commandSyntax = clamp(input['commandSyntax'], 2000);
  const codeSnippet = clamp(input['codeSnippet'], 4000);
  const itemCodeId = clamp(input['itemCodeId'], 40);

  if (
    !titleAr &&
    !titleEn &&
    !commandSyntax &&
    !codeSnippet &&
    !summaryAr &&
    !summaryEn &&
    !previewImageUrl &&
    !externalUrl &&
    !itemCodeId
  ) {
    throw new Error('Please enter at least one content field');
  }

  const now = Date.now();
  const id = sanitizeId(`${category}-${now}`);
  const item: StoredCatalogItem = {
    id,
    category,
    subType,
    titleAr: titleAr || titleEn,
    titleEn: titleEn || titleAr,
    summaryAr,
    summaryEn,
    contentText,
    commandSyntax,
    shortcuts: sanitizeTags(input['shortcutsInput'] ?? input['shortcuts']),
    codeSnippet,
    itemCodeId,
    externalUrl,
    ...(sourcePageUrl ? { sourcePageUrl } : {}),
    previewImageUrl,
    tags: sanitizeTags(input['tagsInput'] ?? input['tags']),
    searchPriority: Math.max(0, Math.min(100, Math.round(Number(input['searchPriority']) || 50))),
    isPublished: input['isPublished'] !== false,
    authorId: author.id,
    authorName: clamp(author.globalName || author.username, 100) || 'Staff',
    viewsCount: Math.max(0, Math.round(Number(input['viewsCount']) || 0)),
    downloadsCount: Math.max(0, Math.round(Number(input['downloadsCount']) || 0)),
    createdAtMs: now,
    updatedAtMs: now,
  };
  db.items.unshift(item);
  saveDb(db);
  return item;
}

export function updateCatalogItem(
  id: string,
  input: Record<string, unknown>,
  role: AppRole,
): StoredCatalogItem | null {
  const db = loadDb();
  const existing = db.items.find((i) => i.id === id);
  if (!existing) return null;

  if (role === 'moderator') {
    if (typeof input['isPublished'] === 'boolean') {
      existing.isPublished = input['isPublished'];
      existing.updatedAtMs = Date.now();
      saveDb(db);
    }
    return existing;
  }

  if (input['category'] !== undefined) {
    const category = sanitizeId(String(input['category']));
    if (!db.sections.some((s) => s.id === category)) {
      throw new Error('Selected section does not exist');
    }
    existing.category = category;
  }
  if (input['subType'] !== undefined) {
    const subType = String(input['subType']) as SubTypeId;
    if (!VALID_SUBTYPES.has(subType)) throw new Error('Invalid subType');
    existing.subType = subType;
  }
  if (input['titleAr'] !== undefined) {
    existing.titleAr = clamp(input['titleAr'], 140);
  }
  if (input['titleEn'] !== undefined) {
    existing.titleEn = clamp(input['titleEn'], 140);
  }
  if (input['summaryAr'] !== undefined) existing.summaryAr = clamp(input['summaryAr'], 400);
  if (input['summaryEn'] !== undefined) existing.summaryEn = clamp(input['summaryEn'], 400);
  if (input['contentText'] !== undefined) existing.contentText = clamp(input['contentText'], 4000);
  if (input['commandSyntax'] !== undefined) existing.commandSyntax = clamp(input['commandSyntax'], 2000);
  if (input['shortcutsInput'] !== undefined || input['shortcuts'] !== undefined) {
    existing.shortcuts = sanitizeTags(input['shortcutsInput'] ?? input['shortcuts']);
  }
  if (input['codeSnippet'] !== undefined) existing.codeSnippet = clamp(input['codeSnippet'], 4000);
  if (input['itemCodeId'] !== undefined) existing.itemCodeId = clamp(input['itemCodeId'], 40);
  if (input['externalUrl'] !== undefined) {
    const nextUrl = clamp(input['externalUrl'], 600);
    if (!isSafeUrl(nextUrl)) throw new Error('Invalid external URL');
    existing.externalUrl = nextUrl;
  }
  if (input['sourcePageUrl'] !== undefined) {
    const nextSourceUrl = clamp(input['sourcePageUrl'], 600);
    if (!isSafeUrl(nextSourceUrl)) throw new Error('Invalid source page URL');
    existing.sourcePageUrl = nextSourceUrl;
  }
  if (input['previewImageUrl'] !== undefined) {
    const nextImg = clamp(input['previewImageUrl'], 600);
    if (!isSafeUrl(nextImg)) throw new Error('Invalid preview image URL');
    existing.previewImageUrl = nextImg;
  }
  if (input['tagsInput'] !== undefined || input['tags'] !== undefined) {
    existing.tags = sanitizeTags(input['tagsInput'] ?? input['tags']);
  }
  if (input['searchPriority'] !== undefined) {
    existing.searchPriority = Math.max(
      0,
      Math.min(100, Math.round(Number(input['searchPriority']) || 0)),
    );
  }
  if (typeof input['isPublished'] === 'boolean') {
    existing.isPublished = input['isPublished'];
  }
  existing.updatedAtMs = Date.now();
  saveDb(db);
  return existing;
}

export function deleteCatalogItem(id: string): boolean {
  const db = loadDb();
  const idx = db.items.findIndex((i) => i.id === id);
  if (idx === -1) return false;
  db.items.splice(idx, 1);
  saveDb(db);
  return true;
}

export function incrementItemMetric(id: string, kind: 'view' | 'download'): void {
  const db = loadDb();
  const item = getItemMap(db).get(id);
  if (!item || !item.isPublished) return;
  if (kind === 'view') item.viewsCount += 1;
  else item.downloadsCount += 1;
  scheduleSaveDb(db);
}

// ================= CUSTOM PAGES CRUD =================
export function createCustomPage(
  input: Record<string, unknown>,
  author: DiscordUserProfile,
): StoredCustomPage {
  const db = loadDb();
  const titleAr = clamp(input['titleAr'], 140);
  const titleEn = clamp(input['titleEn'], 140);
  if (!titleAr && !titleEn) throw new Error('Page title is required');

  const coverImageUrl = clamp(input['coverImageUrl'], 600);
  if (!isSafeUrl(coverImageUrl)) throw new Error('Invalid cover image URL');

  const slug = sanitizeSlug(String(input['slug'] || titleEn || titleAr));
  const id = sanitizeId(`page-${slug}-${Date.now().toString(36)}`);
  const now = Date.now();

  const page: StoredCustomPage = {
    id,
    slug,
    titleAr: titleAr || titleEn,
    titleEn: titleEn || titleAr,
    bodyAr: clamp(input['bodyAr'], 8000),
    bodyEn: clamp(input['bodyEn'], 8000),
    coverImageUrl,
    isPublished: input['isPublished'] !== false,
    showInNav: Boolean(input['showInNav']),
    authorId: author.id,
    authorName: clamp(author.globalName || author.username, 100) || 'Staff',
    createdAtMs: now,
    updatedAtMs: now,
  };
  db.pages.unshift(page);
  saveDb(db);
  return page;
}

export function updateCustomPage(
  id: string,
  input: Record<string, unknown>,
  role: AppRole,
): StoredCustomPage | null {
  const db = loadDb();
  const existing = db.pages.find((p) => p.id === id);
  if (!existing) return null;

  if (role === 'moderator') {
    if (typeof input['isPublished'] === 'boolean') {
      existing.isPublished = input['isPublished'];
      existing.updatedAtMs = Date.now();
      saveDb(db);
    }
    return existing;
  }

  if (input['slug'] !== undefined) {
    existing.slug = sanitizeSlug(String(input['slug']));
  }
  if (input['titleAr'] !== undefined) existing.titleAr = clamp(input['titleAr'], 140) || existing.titleAr;
  if (input['titleEn'] !== undefined) existing.titleEn = clamp(input['titleEn'], 140) || existing.titleEn;
  if (input['bodyAr'] !== undefined) existing.bodyAr = clamp(input['bodyAr'], 8000);
  if (input['bodyEn'] !== undefined) existing.bodyEn = clamp(input['bodyEn'], 8000);
  if (input['coverImageUrl'] !== undefined) {
    const nextCover = clamp(input['coverImageUrl'], 600);
    if (!isSafeUrl(nextCover)) throw new Error('Invalid cover image URL');
    existing.coverImageUrl = nextCover;
  }
  if (typeof input['isPublished'] === 'boolean') existing.isPublished = input['isPublished'];
  if (typeof input['showInNav'] === 'boolean') existing.showInNav = input['showInNav'];
  existing.updatedAtMs = Date.now();
  saveDb(db);
  return existing;
}

export function deleteCustomPage(id: string): boolean {
  const db = loadDb();
  const idx = db.pages.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  db.pages.splice(idx, 1);
  saveDb(db);
  return true;
}

export function updateTeamUser(
  uid: string,
  role: AppRole,
  isActive: boolean,
): StoredTeamUser | null {
  if (!VALID_ROLES.has(role)) throw new Error('Invalid role');
  const db = loadDb();
  const user = db.users.find((u) => u.uid === uid || u.discordId === uid);
  if (!user) return null;
  user.role = role;
  user.manualRoleOverride = role;
  user.isActive = Boolean(isActive);
  user.updatedAtMs = Date.now();
  saveDb(db);
  return user;
}

export function updateDiscordSettings(
  input: Record<string, unknown>,
  updatedBy: string,
): StoredSiteSettings {
  const db = loadDb();
  const inviteUrl = clamp(input['guildInviteUrl'], 300);
  if (inviteUrl && (!isSafeUrl(inviteUrl) || !inviteUrl.startsWith('https://'))) {
    throw new Error('Discord invite URL must start with https://');
  }
  const validateSnowflake = (val: unknown, label: string): string => {
    const clean = clamp(val, 40);
    if (clean && !/^\d{15,25}$/.test(clean)) {
      throw new Error(`${label} must be a numeric Discord ID (15-25 digits).`);
    }
    return clean;
  };
  db.settings = {
    guildInviteUrl: inviteUrl,
    serverNameAr: clamp(input['serverNameAr'], 120) || db.settings.serverNameAr,
    serverNameEn: clamp(input['serverNameEn'], 120) || db.settings.serverNameEn,
    guildId: validateSnowflake(input['guildId'], 'Guild ID'),
    adminRoleId: validateSnowflake(input['adminRoleId'], 'Admin Role ID'),
    editorRoleId: validateSnowflake(input['editorRoleId'], 'Editor Role ID'),
    modRoleId: validateSnowflake(input['modRoleId'], 'Moderator Role ID'),
    adminRoleLabel: clamp(input['adminRoleLabel'], 80) || 'Admin / مدير',
    editorRoleLabel: clamp(input['editorRoleLabel'], 80) || 'Editor / محرر',
    modRoleLabel: clamp(input['modRoleLabel'], 80) || 'Moderator / مشرف',
    updatedBy: clamp(updatedBy, 128),
    updatedAtMs: Date.now(),
  };
  saveDb(db);
  return db.settings;
}
