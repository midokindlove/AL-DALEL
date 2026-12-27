import { matchesTokenGroups, normalizeSearchText, tokenizeSearchGroups } from './search';
import type { CatalogItem, CategoryId, Language, PortalSection } from '../types/portal';

export type SortOption = 'priority' | 'newest' | 'popular';
export type DateRangeOption = 'all' | 'week' | 'month';

export interface IntroFilterGroup {
  id: string;
  labelAr: string;
  labelEn: string;
  keywords: string[];
}

export const INTRO_FILTER_GROUPS: IntroFilterGroup[] = [
  { id: 'all', labelAr: 'الكل', labelEn: 'All', keywords: [] },
  {
    id: 'house',
    labelAr: 'بيوت وشقق',
    labelEn: 'Houses & Apartments',
    keywords: ['house', 'home', 'apartment', 'villa', 'flat', 'mansion', 'safehouse', 'loft', 'condo', 'بيت', 'منزل', 'شقة', 'فيلا'],
  },
  {
    id: 'garage',
    labelAr: 'كراجات وورش',
    labelEn: 'Garages & Workshops',
    keywords: ['garage', 'workshop', 'mechanic', 'repair', 'mod', 'hangar', 'warehouse', 'depot', 'storage', 'كراج', 'ورشة', 'مستودع'],
  },
  {
    id: 'police',
    labelAr: 'شرطة وأمن',
    labelEn: 'Police & Security',
    keywords: ['police', 'pd', 'lapd', 'sfpd', 'lvpd', 'swat', 'fbi', 'sheriff', 'prison', 'jail', 'court', 'شرطة', 'سجن', 'مركز'],
  },
  {
    id: 'shop',
    labelAr: 'محلات ومطاعم',
    labelEn: 'Shops & Restaurants',
    keywords: ['shop', 'store', 'market', 'mall', 'burger', 'pizza', 'cluckin', 'diner', 'restaurant', 'bar', 'club', 'casino', 'bank', 'محل', 'متجر', 'مطعم', 'بنك'],
  },
  {
    id: 'office',
    labelAr: 'مكاتب وشركات',
    labelEn: 'Offices & HQs',
    keywords: ['office', 'company', 'hq', 'studio', 'station', 'lobby', 'conference', 'hospital', 'clinic', 'مكتب', 'شركة', 'مقر', 'مستشفى'],
  },
];

export const INTRO_GROUP_SYNONYMS: Record<string, string[]> = Object.fromEntries(
  INTRO_FILTER_GROUPS.filter((g) => g.id !== 'all').map((g) => [
    g.id,
    g.keywords.map((k) => normalizeSearchText(k)).filter(Boolean),
  ]),
);

export function isCommandSection(categoryId: CategoryId): boolean {
  return categoryId === 'commands' || categoryId === 'rules';
}

export function isIntroSection(categoryId: CategoryId): boolean {
  return categoryId === 'images';
}

export function isVehiclesSection(categoryId: CategoryId): boolean {
  return categoryId === 'vehicles';
}

export function isObjectsSection(categoryId: CategoryId): boolean {
  return categoryId === 'objects';
}

export function buildSearchIndexMap(
  items: CatalogItem[],
  sections: PortalSection[],
): Map<string, string> {
  const secMap = new Map(sections.map((s) => [s.id, s]));
  const map = new Map<string, string>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const sec = secMap.get(item.category);
    const haystack = normalizeSearchText(
      [
        item.titleAr,
        item.titleEn,
        item.summaryAr,
        item.summaryEn,
        item.contentText,
        item.commandSyntax,
        item.codeSnippet || '',
        item.itemCodeId || '',
        ...(item.shortcuts || []),
        ...item.tags,
        item.category,
        item.subType,
        sec?.labelAr || '',
        sec?.labelEn || '',
        sec?.shortAr || '',
        sec?.shortEn || '',
      ].join(' '),
    );
    map.set(item.id, haystack);
  }
  return map;
}

export function matchesIntroGroup(item: CatalogItem, normalizedHaystack: string, groupId: string): boolean {
  if (!groupId || groupId === 'all') return true;
  const keywords = INTRO_GROUP_SYNONYMS[groupId];
  if (!keywords || keywords.length === 0) return true;
  const text = `${normalizedHaystack} ${normalizeSearchText(item.subType)}`;
  return keywords.some((kw) => text.includes(kw));
}

export interface CommandShortcutOption {
  value: string;
  label: string;
  count: number;
}

export function buildCommandShortcutOptions(
  items: CatalogItem[],
  categoryId: CategoryId = 'commands',
): CommandShortcutOption[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.isPublished || item.category !== categoryId) continue;
    const list = item.shortcuts || [];
    for (const sc of list) {
      const cleaned = sc.trim();
      if (!cleaned) continue;
      counts.set(cleaned, (counts.get(cleaned) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export interface FilterCatalogOptions {
  items: CatalogItem[];
  sections: PortalSection[];
  searchIndex: Map<string, string>;
  query: string;
  selectedCategory: CategoryId | 'all';
  selectedShortcut?: string;
  selectedIntroGroup?: string;
  dateRange?: DateRangeOption;
  sortBy?: SortOption;
  nowMs?: number;
}

export function filterAndSortCatalogItems({
  items,
  sections,
  searchIndex,
  query,
  selectedCategory,
  selectedShortcut = 'all',
  selectedIntroGroup = 'all',
  dateRange = 'all',
  sortBy = 'priority',
  nowMs = Date.now(),
}: FilterCatalogOptions): CatalogItem[] {
  const groups = tokenizeSearchGroups(query);
  const qNorm = normalizeSearchText(query).replace(/^\/+/, '');
  const secBoost = new Map(sections.map((s) => [s.id, s.searchBoost || 0]));
  const shortcutNorm =
    selectedShortcut && selectedShortcut !== 'all'
      ? normalizeSearchText(selectedShortcut).replace(/^\/+/, '')
      : '';

  const cutoffMs =
    dateRange === 'week'
      ? nowMs - 7 * 24 * 60 * 60 * 1000
      : dateRange === 'month'
        ? nowMs - 30 * 24 * 60 * 60 * 1000
        : 0;

  const matched: Array<{ item: CatalogItem; score: number }> = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.isPublished) continue;
    if (selectedCategory !== 'all' && item.category !== selectedCategory) continue;
    if (cutoffMs > 0 && (item.updatedAtMs || item.createdAtMs || 0) < cutoffMs) continue;

    if (shortcutNorm && isCommandSection(item.category)) {
      const itemShortcuts = (item.shortcuts || []).map((s) =>
        normalizeSearchText(s).replace(/^\/+/, ''),
      );
      if (!itemShortcuts.includes(shortcutNorm)) continue;
    }

    const hay = searchIndex.get(item.id) || '';
    if (isIntroSection(selectedCategory) && selectedIntroGroup !== 'all') {
      if (!matchesIntroGroup(item, hay, selectedIntroGroup)) continue;
    }

    if (groups.length > 0 && !matchesTokenGroups(hay, groups)) continue;

    let score = (item.searchPriority || 0) + (secBoost.get(item.category) || 0);
    if (qNorm) {
      const codeId = (item.itemCodeId || '').toLowerCase();
      const title = normalizeSearchText(`${item.titleAr} ${item.titleEn}`);
      const cmd = normalizeSearchText(`${item.commandSyntax} ${item.codeSnippet || ''}`);
      if (codeId && codeId === qNorm) score += 220;
      else if (codeId && codeId.includes(qNorm)) score += 70;
      if ((item.shortcuts || []).some((s) => normalizeSearchText(s).replace(/^\/+/, '') === qNorm)) {
        score += 240;
      }
      if (title.includes(qNorm)) score += 75;
      if (cmd.includes(qNorm)) score += 60;
      if (item.category === 'commands') score += 20;
    }

    matched.push({ item, score });
  }

  matched.sort((a, b) => {
    if (sortBy === 'newest') {
      return (b.item.updatedAtMs || b.item.createdAtMs || 0) - (a.item.updatedAtMs || a.item.createdAtMs || 0);
    }
    if (sortBy === 'popular') {
      return (b.item.viewsCount || 0) - (a.item.viewsCount || 0) || b.score - a.score;
    }
    return b.score - a.score || (b.item.updatedAtMs || 0) - (a.item.updatedAtMs || 0);
  });

  return matched.map((m) => m.item);
}

export interface GroupedCatalogBucket {
  categoryId: CategoryId;
  section: PortalSection | null;
  items: CatalogItem[];
  totalCount: number;
}

export function buildFeaturedGroups(
  items: CatalogItem[],
  sections: PortalSection[],
  perSectionLimit = 4,
): GroupedCatalogBucket[] {
  const buckets = new Map<CategoryId, CatalogItem[]>();
  for (const item of items) {
    if (!item.isPublished) continue;
    const list = buckets.get(item.category);
    if (list) list.push(item);
    else buckets.set(item.category, [item]);
  }

  const orderedSections = [...sections]
    .filter((s) => s.isVisible && !isObjectsSection(s.id))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const result: GroupedCatalogBucket[] = [];
  for (const sec of orderedSections) {
    const raw = buckets.get(sec.id) || [];
    if (raw.length === 0) continue;
    const sorted = [...raw].sort(
      (a, b) => (b.searchPriority || 0) - (a.searchPriority || 0) || (b.viewsCount || 0) - (a.viewsCount || 0),
    );
    const limit = isCommandSection(sec.id) ? Math.max(perSectionLimit, 6) : perSectionLimit;
    result.push({
      categoryId: sec.id,
      section: sec,
      items: sorted.slice(0, limit),
      totalCount: raw.length,
    });
  }
  return result;
}

export function buildGroupedSearchResults(
  filteredItems: CatalogItem[],
  sections: PortalSection[],
  perGroupLimit = 8,
): GroupedCatalogBucket[] {
  const secMap = new Map(sections.map((s) => [s.id, s]));
  const buckets = new Map<CategoryId, CatalogItem[]>();
  for (const item of filteredItems) {
    const list = buckets.get(item.category);
    if (list) list.push(item);
    else buckets.set(item.category, [item]);
  }

  const entries = [...buckets.entries()].map(([categoryId, list]) => {
    const section = secMap.get(categoryId) || null;
    const limit = isCommandSection(categoryId) ? Math.max(perGroupLimit, 12) : perGroupLimit;
    return {
      categoryId,
      section,
      items: list.slice(0, limit),
      totalCount: list.length,
    };
  });

  entries.sort((a, b) => {
    const orderA = a.section?.sortOrder ?? 999;
    const orderB = b.section?.sortOrder ?? 999;
    return orderA - orderB;
  });

  return entries;
}

export function formatCategoryCount(count: number, lang: Language): string {
  return new Intl.NumberFormat(lang === 'ar' ? 'en-US' : 'en-US').format(count);
}
