import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCommandShortcutOptions,
  buildFeaturedGroups,
  buildGroupedSearchResults,
  buildSearchIndexMap,
  filterAndSortCatalogItems,
} from './catalog';
import type { CatalogItem, PortalSection } from '../types/portal';

const NOW = 1_760_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

const sections: PortalSection[] = [
  {
    id: 'commands',
    labelAr: 'الأوامر',
    labelEn: 'Commands',
    shortAr: 'الأوامر',
    shortEn: 'Commands',
    descAr: '',
    descEn: '',
    storageType: 'text',
    storageLabelAr: '',
    storageLabelEn: '',
    searchBoost: 20,
    sortOrder: 1,
    showInNav: true,
    isVisible: true,
    updatedAtMs: NOW,
  },
  {
    id: 'vehicles',
    labelAr: 'السيارات',
    labelEn: 'Vehicles',
    shortAr: 'السيارات',
    shortEn: 'Vehicles',
    descAr: '',
    descEn: '',
    storageType: 'external_image',
    storageLabelAr: '',
    storageLabelEn: '',
    searchBoost: 5,
    sortOrder: 2,
    showInNav: true,
    isVisible: true,
    updatedAtMs: NOW,
  },
];

const items: CatalogItem[] = [
  {
    id: 'cmd-1',
    category: 'commands',
    subType: 'server',
    titleAr: 'تصليح السيارة',
    titleEn: 'Repair Vehicle',
    summaryAr: 'أمر الميكانيكي لإصلاح المركبة',
    summaryEn: 'Mechanic command to repair vehicle',
    contentText: '',
    commandSyntax: '/fixveh',
    shortcuts: ['/fix', '/repair'],
    externalUrl: '',
    previewImageUrl: '',
    tags: ['mechanic', 'repair'],
    searchPriority: 50,
    isPublished: true,
    authorId: 'u1',
    authorName: 'Staff',
    viewsCount: 120,
    downloadsCount: 0,
    createdAtMs: NOW - 3 * DAY,
    updatedAtMs: NOW - 3 * DAY,
  },
  {
    id: 'veh-400',
    category: 'vehicles',
    subType: 'vehicle',
    titleAr: 'لاندستوكر',
    titleEn: 'Landstalker',
    summaryAr: 'سيارة دفع رباعي',
    summaryEn: 'SUV vehicle',
    contentText: '',
    commandSyntax: '',
    itemCodeId: '400',
    externalUrl: '',
    previewImageUrl: './assets/vehicles/400.webp',
    tags: ['suv', 'car'],
    searchPriority: 30,
    isPublished: true,
    authorId: 'u1',
    authorName: 'Staff',
    viewsCount: 450,
    downloadsCount: 0,
    createdAtMs: NOW - 20 * DAY,
    updatedAtMs: NOW - 20 * DAY,
  },
  {
    id: 'draft-1',
    category: 'commands',
    subType: 'server',
    titleAr: 'مسودة',
    titleEn: 'Draft Command',
    summaryAr: '',
    summaryEn: '',
    contentText: '',
    commandSyntax: '/hidden',
    externalUrl: '',
    previewImageUrl: '',
    tags: [],
    searchPriority: 99,
    isPublished: false,
    authorId: 'u1',
    authorName: 'Staff',
    viewsCount: 999,
    downloadsCount: 0,
    createdAtMs: NOW,
    updatedAtMs: NOW,
  },
];

describe('catalog filtering, sorting, and grouping', () => {
  const searchIndex = buildSearchIndexMap(items, sections);

  it('excludes unpublished drafts from results and featured buckets', () => {
    const all = filterAndSortCatalogItems({
      items,
      sections,
      searchIndex,
      query: '',
      selectedCategory: 'all',
      nowMs: NOW,
    });
    assert.equal(all.length, 2);
    assert.ok(all.every((i) => i.isPublished));
  });

  it('matches bilingual synonym query and exact vehicle ID', () => {
    const mech = filterAndSortCatalogItems({
      items,
      sections,
      searchIndex,
      query: 'ميكانيكي',
      selectedCategory: 'all',
      nowMs: NOW,
    });
    assert.equal(mech[0]?.id, 'cmd-1');

    const byId = filterAndSortCatalogItems({
      items,
      sections,
      searchIndex,
      query: '400',
      selectedCategory: 'all',
      nowMs: NOW,
    });
    assert.equal(byId[0]?.id, 'veh-400');
  });

  it('filters by date range and sorts by popularity', () => {
    const week = filterAndSortCatalogItems({
      items,
      sections,
      searchIndex,
      query: '',
      selectedCategory: 'all',
      dateRange: 'week',
      nowMs: NOW,
    });
    assert.deepEqual(
      week.map((i) => i.id),
      ['cmd-1'],
    );

    const popular = filterAndSortCatalogItems({
      items,
      sections,
      searchIndex,
      query: '',
      selectedCategory: 'all',
      sortBy: 'popular',
      nowMs: NOW,
    });
    assert.equal(popular[0]?.id, 'veh-400');
  });

  it('extracts command shortcut options and groups featured/search buckets', () => {
    const shortcuts = buildCommandShortcutOptions(items, 'commands');
    assert.deepEqual(
      shortcuts.map((s) => s.value),
      ['/fix', '/repair'],
    );

    const featured = buildFeaturedGroups(items, sections);
    assert.equal(featured.length, 2);
    assert.equal(featured[0].categoryId, 'commands');

    const grouped = buildGroupedSearchResults(
      items.filter((i) => i.isPublished),
      sections,
    );
    assert.equal(grouped.length, 2);
  });
});
