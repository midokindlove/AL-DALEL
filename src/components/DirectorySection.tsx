import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  RotateCcw,
  Search,
} from 'lucide-react';
import { getText, UI_COPY } from '../data/i18n';
import {
  buildCommandShortcutOptions,
  buildFeaturedGroups,
  buildGroupedSearchResults,
  buildSearchIndexMap,
  filterAndSortCatalogItems,
  INTRO_FILTER_GROUPS,
  isCommandSection,
  isIntroSection,
  isObjectsSection,
  type DateRangeOption,
  type SortOption,
} from '../lib/catalog';
import {
  fetchObjectsCatalog,
  type ObjectsCatalogResponse,
  type ObjectsCategoryOption,
} from '../services/portalApi';
import type { CatalogItem, CategoryId, Language, PortalSection } from '../types/portal';
import { CatalogCard, CommandList, resolveSectionMeta } from './CatalogCard';

const CMD_PAGE_STEP = 60;
const CARD_PAGE_STEP = 24;
const OBJECTS_PAGE_LIMIT = 48;

interface DirectorySectionProps {
  lang: Language;
  sections: PortalSection[];
  items: CatalogItem[];
  loadingData: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: CategoryId | 'all';
  onCategoryChange: (cat: CategoryId | 'all') => void;
  objectCategories: ObjectsCategoryOption[];
  objectsTotalCount: number | null;
  onSelectItem: (item: CatalogItem) => void;
}

export function DirectorySection({
  lang,
  sections,
  items,
  loadingData,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onCategoryChange,
  objectCategories,
  objectsTotalCount,
  onSelectItem,
}: DirectorySectionProps) {
  const t = UI_COPY[lang];
  const deferredQuery = useDeferredValue(searchQuery);

  const [selectedShortcut, setSelectedShortcut] = useState<string>('all');
  const [selectedIntroGroup, setSelectedIntroGroup] = useState<string>('all');
  const [dateRange, setDateRange] = useState<DateRangeOption>('all');
  const [sortBy, setSortBy] = useState<SortOption>('priority');
  const [visibleCmdCount, setVisibleCmdCount] = useState(CMD_PAGE_STEP);
  const [visibleCardCount, setVisibleCardCount] = useState(CARD_PAGE_STEP);

  // 3D Objects catalog server-paginated state
  const [objectsCategory, setObjectsCategory] = useState<string>('all');
  const [objectsPage, setObjectsPage] = useState<number>(1);
  const [objectsData, setObjectsData] = useState<ObjectsCatalogResponse | null>(null);
  const [objectsLoading, setObjectsLoading] = useState<boolean>(false);

  // Live 3D Objects preview inside global search
  const [searchObjectsData, setSearchObjectsData] = useState<ObjectsCatalogResponse | null>(null);

  const visibleSections = useMemo(
    () => [...sections].filter((s) => s.isVisible).sort((a, b) => a.sortOrder - b.sortOrder),
    [sections],
  );

  const countsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (!item.isPublished) continue;
      map.set(item.category, (map.get(item.category) || 0) + 1);
    }
    if (typeof objectsTotalCount === 'number') {
      map.set('objects', objectsTotalCount);
    }
    return map;
  }, [items, objectsTotalCount]);

  const searchIndex = useMemo(() => buildSearchIndexMap(items, sections), [items, sections]);

  const shortcutOptions = useMemo(
    () =>
      isCommandSection(selectedCategory)
        ? buildCommandShortcutOptions(items, selectedCategory)
        : [],
    [items, selectedCategory],
  );

  // Reset pagination when switching filters/category
  useEffect(() => {
    setVisibleCmdCount(CMD_PAGE_STEP);
    setVisibleCardCount(CARD_PAGE_STEP);
  }, [selectedCategory, deferredQuery, selectedShortcut, selectedIntroGroup, dateRange, sortBy]);

  useEffect(() => {
    setSelectedShortcut('all');
    setSelectedIntroGroup('all');
    if (isObjectsSection(selectedCategory)) {
      setObjectsPage(1);
    }
  }, [selectedCategory]);

  // Fetch server-paginated 11,350 objects when objects tab is active
  useEffect(() => {
    if (!isObjectsSection(selectedCategory)) return;
    let cancelled = false;
    setObjectsLoading(true);
    fetchObjectsCatalog({
      category: objectsCategory,
      q: deferredQuery,
      page: objectsPage,
      limit: OBJECTS_PAGE_LIMIT,
    })
      .then((res) => {
        if (!cancelled) setObjectsData(res);
      })
      .catch(() => {
        if (!cancelled) setObjectsData(null);
      })
      .finally(() => {
        if (!cancelled) setObjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCategory, objectsCategory, deferredQuery, objectsPage]);

  // Fetch matching objects preview during global cross-section search
  useEffect(() => {
    const q = deferredQuery.trim();
    if (selectedCategory !== 'all' || !q) {
      setSearchObjectsData(null);
      return;
    }
    let cancelled = false;
    fetchObjectsCatalog({ q, page: 1, limit: 8 })
      .then((res) => {
        if (!cancelled) setSearchObjectsData(res.filteredTotal > 0 ? res : null);
      })
      .catch(() => {
        if (!cancelled) setSearchObjectsData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCategory, deferredQuery]);

  const filteredItems = useMemo(
    () =>
      filterAndSortCatalogItems({
        items,
        sections,
        searchIndex,
        query: deferredQuery,
        selectedCategory,
        selectedShortcut,
        selectedIntroGroup,
        dateRange,
        sortBy,
      }),
    [
      items,
      sections,
      searchIndex,
      deferredQuery,
      selectedCategory,
      selectedShortcut,
      selectedIntroGroup,
      dateRange,
      sortBy,
    ],
  );

  const featuredGroups = useMemo(() => buildFeaturedGroups(items, sections, 4), [items, sections]);
  const groupedSearchResults = useMemo(
    () => buildGroupedSearchResults(filteredItems, sections, 8),
    [filteredItems, sections],
  );

  const isSearching = deferredQuery.trim().length > 0;
  const hasActiveFilters =
    isSearching ||
    selectedShortcut !== 'all' ||
    selectedIntroGroup !== 'all' ||
    dateRange !== 'all' ||
    objectsCategory !== 'all';

  const handleResetFilters = () => {
    onSearchChange('');
    setSelectedShortcut('all');
    setSelectedIntroGroup('all');
    setDateRange('all');
    setSortBy('priority');
    setObjectsCategory('all');
    setObjectsPage(1);
  };

  const activeSectionMeta =
    selectedCategory !== 'all' ? resolveSectionMeta(selectedCategory, sections) : null;

  const isShowingObjects = isObjectsSection(selectedCategory);

  return (
    <section
      id="directory"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 scroll-mt-28 md:scroll-mt-16"
    >
      {/* Category Tabs */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display-gta text-2xl sm:text-3xl font-extrabold text-[#F4F1EA]">
              {activeSectionMeta
                ? getText(lang, activeSectionMeta.labelAr, activeSectionMeta.labelEn)
                : isSearching
                  ? t.searchResultsHeading
                  : t.sectionsHeading}
            </h2>
            {!activeSectionMeta && !isSearching && (
              <p className="text-sm text-[#A19E95] mt-1">{t.sectionsSubtitle}</p>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.resetFilters}
            </button>
          )}
        </div>

        {/* Underline tab strip */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-[#272930]">
          <button
            type="button"
            onClick={() => onCategoryChange('all')}
            className={`relative px-3.5 py-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedCategory === 'all'
                ? 'text-[#E89B2D] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#E89B2D]'
                : 'text-[#A19E95] hover:text-[#F4F1EA]'
            }`}
          >
            {t.filterAll}
          </button>

          {visibleSections.map((sec) => {
            const count = countsByCategory.get(sec.id);
            const isActive = selectedCategory === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onCategoryChange(sec.id)}
                className={`relative inline-flex items-center gap-2 px-3.5 py-3 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#E89B2D] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#E89B2D]'
                    : 'text-[#A19E95] hover:text-[#F4F1EA]'
                }`}
              >
                <span>{getText(lang, sec.shortAr || sec.labelAr, sec.shortEn || sec.labelEn)}</span>
                {typeof count === 'number' && (
                  <span className="text-[11px] text-[#7D7B74] tabular-nums">
                    {count.toLocaleString('en-US')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Inline filter bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative w-full md:max-w-sm">
            <Search className="w-4 h-4 text-[#A19E95] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (isShowingObjects) setObjectsPage(1);
              }}
              placeholder={t.heroSearchPlaceholder}
              aria-label={t.heroSearchPlaceholder}
              className="w-full h-10 rounded-xl bg-[#141518] border border-[#272930] focus:border-[#E89B2D] focus:outline-none ps-10 pe-3 text-sm text-[#F4F1EA] placeholder:text-[#7D7B74]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isShowingObjects && (
              <div className="relative inline-flex items-center">
                <Filter className="w-3.5 h-3.5 text-[#A19E95] absolute start-3 pointer-events-none" />
                <select
                  value={objectsCategory}
                  onChange={(e) => {
                    setObjectsCategory(e.target.value);
                    setObjectsPage(1);
                  }}
                  aria-label={lang === 'ar' ? 'تصنيف الأبجكتات' : 'Objects category'}
                  className="appearance-none h-10 rounded-xl bg-[#141518] border border-[#272930] focus:border-[#E89B2D] focus:outline-none ps-9 pe-9 text-xs text-[#F4F1EA] cursor-pointer"
                >
                  <option value="all">{lang === 'ar' ? 'كل التصنيفات' : 'All Categories'}</option>
                  {(objectsData?.categories || objectCategories).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {getText(lang, cat.labelAr, cat.labelEn)} ({cat.count.toLocaleString('en-US')})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#A19E95] absolute end-3 pointer-events-none" />
              </div>
            )}

            {isCommandSection(selectedCategory) && shortcutOptions.length > 0 && (
              <div className="relative inline-flex items-center">
                <select
                  value={selectedShortcut}
                  onChange={(e) => setSelectedShortcut(e.target.value)}
                  aria-label={lang === 'ar' ? 'تصفية حسب الاختصار' : 'Filter by shortcut'}
                  className="appearance-none h-10 rounded-xl bg-[#141518] border border-[#272930] focus:border-[#E89B2D] focus:outline-none ps-3.5 pe-9 text-xs text-[#F4F1EA] cursor-pointer"
                >
                  <option value="all">{lang === 'ar' ? 'كل الاختصارات' : 'All Shortcuts'}</option>
                  {shortcutOptions.slice(0, 40).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#A19E95] absolute end-3 pointer-events-none" />
              </div>
            )}

            {isIntroSection(selectedCategory) && (
              <div className="relative inline-flex items-center">
                <select
                  value={selectedIntroGroup}
                  onChange={(e) => setSelectedIntroGroup(e.target.value)}
                  aria-label={lang === 'ar' ? 'نوع الداخلية' : 'Interior type'}
                  className="appearance-none h-10 rounded-xl bg-[#141518] border border-[#272930] focus:border-[#E89B2D] focus:outline-none ps-3.5 pe-9 text-xs text-[#F4F1EA] cursor-pointer"
                >
                  {INTRO_FILTER_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {getText(lang, g.labelAr, g.labelEn)}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#A19E95] absolute end-3 pointer-events-none" />
              </div>
            )}

            {!isShowingObjects && (
              <>
                <div className="relative inline-flex items-center">
                  <select
                    value={dateRange}
                    onChange={(e) => setDateRange(e.target.value as DateRangeOption)}
                    aria-label={t.searchDateFilter}
                    className="appearance-none h-10 rounded-xl bg-[#141518] border border-[#272930] focus:border-[#E89B2D] focus:outline-none ps-3.5 pe-9 text-xs text-[#F4F1EA] cursor-pointer"
                  >
                    <option value="all">{t.dateAll}</option>
                    <option value="week">{t.dateWeek}</option>
                    <option value="month">{t.dateMonth}</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#A19E95] absolute end-3 pointer-events-none" />
                </div>

                <div className="relative inline-flex items-center">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    aria-label={lang === 'ar' ? 'الترتيب' : 'Sort'}
                    className="appearance-none h-10 rounded-xl bg-[#141518] border border-[#272930] focus:border-[#E89B2D] focus:outline-none ps-3.5 pe-9 text-xs text-[#F4F1EA] cursor-pointer"
                  >
                    <option value="priority">{t.sortPriority}</option>
                    <option value="newest">{t.sortNewest}</option>
                    <option value="popular">{t.sortPopular}</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#A19E95] absolute end-3 pointer-events-none" />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {isShowingObjects ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-xs text-[#A19E95]">
            <span className="tabular-nums">
              {objectsData
                ? lang === 'ar'
                  ? `عرض ${objectsData.items.length.toLocaleString('en-US')} من ${objectsData.filteredTotal.toLocaleString('en-US')} أبجكت`
                  : `Showing ${objectsData.items.length.toLocaleString('en-US')} of ${objectsData.filteredTotal.toLocaleString('en-US')} objects`
                : lang === 'ar'
                  ? 'جاري تحميل الأبجكتات...'
                  : 'Loading objects...'}
            </span>
            {objectsData && objectsData.totalPages > 1 && (
              <span className="tabular-nums">
                {lang === 'ar'
                  ? `صفحة ${objectsData.page} / ${objectsData.totalPages}`
                  : `Page ${objectsData.page} / ${objectsData.totalPages}`}
              </span>
            )}
          </div>

          {objectsLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-64 rounded-xl border border-[#272930] bg-[#141518] animate-pulse"
                />
              ))}
            </div>
          ) : !objectsData || objectsData.items.length === 0 ? (
            <div className="rounded-xl border border-[#272930] bg-[#141518] p-12 text-center text-sm text-[#A19E95]">
              {t.noResults}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {objectsData.items.map((item, idx) => (
                  <CatalogCard
                    key={item.id}
                    item={item}
                    lang={lang}
                    sections={sections}
                    onSelect={onSelectItem}
                    eager={idx < 8}
                  />
                ))}
              </div>

              {objectsData.totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 pt-4">
                  <button
                    type="button"
                    disabled={objectsPage <= 1}
                    onClick={() => {
                      setObjectsPage((p) => Math.max(1, p - 1));
                      document.getElementById('directory')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D] disabled:opacity-40 text-xs font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
                  >
                    {lang === 'ar' ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <ChevronLeft className="w-4 h-4" />
                    )}
                    {lang === 'ar' ? 'السابق' : 'Previous'}
                  </button>
                  <span className="text-xs font-semibold text-[#A19E95] tabular-nums px-2">
                    {objectsData.page} / {objectsData.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={objectsPage >= objectsData.totalPages}
                    onClick={() => {
                      setObjectsPage((p) => Math.min(objectsData.totalPages, p + 1));
                      document.getElementById('directory')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D] disabled:opacity-40 text-xs font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
                  >
                    {lang === 'ar' ? 'التالي' : 'Next'}
                    {lang === 'ar' ? (
                      <ChevronLeft className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : loadingData ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-60 rounded-xl border border-[#272930] bg-[#141518] animate-pulse"
            />
          ))}
        </div>
      ) : selectedCategory === 'all' && !isSearching && dateRange === 'all' ? (
        /* Featured Showcase by Section */
        <div className="space-y-12">
          {featuredGroups.map((group) => {
            const meta = resolveSectionMeta(group.categoryId, sections);
            return (
              <div key={group.categoryId} className="space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-[#272930]/70 pb-3">
                  <div className="flex items-baseline gap-3">
                    <h3 className="font-display-gta text-xl sm:text-2xl font-bold text-[#F4F1EA]">
                      {getText(lang, meta.labelAr, meta.labelEn)}
                    </h3>
                    <span className="text-xs text-[#7D7B74] tabular-nums">
                      {group.totalCount.toLocaleString('en-US')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCategoryChange(group.categoryId)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>{t.browseAll}</span>
                    {lang === 'ar' ? (
                      <ArrowLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {isCommandSection(group.categoryId) ? (
                  <CommandList items={group.items} lang={lang} />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {group.items.map((item, idx) => (
                      <CatalogCard
                        key={item.id}
                        item={item}
                        lang={lang}
                        sections={sections}
                        onSelect={onSelectItem}
                        eager={idx < 4}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : selectedCategory === 'all' ? (
        /* Cross-Section Grouped Search Results */
        groupedSearchResults.length === 0 && !searchObjectsData ? (
          <div className="rounded-xl border border-[#272930] bg-[#141518] p-12 text-center space-y-3">
            <p className="text-sm text-[#A19E95]">{t.noResults}</p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.resetFilters}
            </button>
          </div>
        ) : (
          <div className="space-y-10">
            {groupedSearchResults.map((group) => {
              const meta = resolveSectionMeta(group.categoryId, sections);
              return (
                <div key={group.categoryId} className="space-y-4">
                  <div className="flex items-center justify-between gap-4 border-b border-[#272930]/70 pb-3">
                    <div className="flex items-baseline gap-3">
                      <h3 className="font-display-gta text-xl font-bold text-[#F4F1EA]">
                        {getText(lang, meta.labelAr, meta.labelEn)}
                      </h3>
                      <span className="text-xs text-[#7D7B74] tabular-nums">
                        {group.totalCount.toLocaleString('en-US')}
                      </span>
                    </div>
                    {group.totalCount > group.items.length && (
                      <button
                        type="button"
                        onClick={() => onCategoryChange(group.categoryId)}
                        className="text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] cursor-pointer"
                      >
                        {t.browseAll} ({group.totalCount.toLocaleString('en-US')})
                      </button>
                    )}
                  </div>

                  {isCommandSection(group.categoryId) ? (
                    <CommandList items={group.items} lang={lang} />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {group.items.map((item) => (
                        <CatalogCard
                          key={item.id}
                          item={item}
                          lang={lang}
                          sections={sections}
                          onSelect={onSelectItem}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {searchObjectsData && searchObjectsData.items.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-[#272930]/70 pb-3">
                  <div className="flex items-baseline gap-3">
                    <h3 className="font-display-gta text-xl font-bold text-[#F4F1EA]">
                      {lang === 'ar' ? 'الأبجكتات' : 'Objects'}
                    </h3>
                    <span className="text-xs text-[#7D7B74] tabular-nums">
                      {searchObjectsData.filteredTotal.toLocaleString('en-US')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCategoryChange('objects')}
                    className="text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] cursor-pointer"
                  >
                    {t.browseAll} ({searchObjectsData.filteredTotal.toLocaleString('en-US')})
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {searchObjectsData.items.map((item) => (
                    <CatalogCard
                      key={item.id}
                      item={item}
                      lang={lang}
                      sections={sections}
                      onSelect={onSelectItem}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-[#272930] bg-[#141518] p-12 text-center space-y-3">
          <p className="text-sm text-[#A19E95]">{t.noResults}</p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t.resetFilters}
          </button>
        </div>
      ) : isCommandSection(selectedCategory) ? (
        <div className="space-y-6">
          <CommandList items={filteredItems.slice(0, visibleCmdCount)} lang={lang} />
          {filteredItems.length > visibleCmdCount && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisibleCmdCount((c) => c + CMD_PAGE_STEP)}
                className="px-6 py-2.5 rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D] text-xs font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
              >
                {lang === 'ar'
                  ? `عرض المزيد (${(filteredItems.length - visibleCmdCount).toLocaleString('en-US')})`
                  : `Load more (${(filteredItems.length - visibleCmdCount).toLocaleString('en-US')})`}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredItems.slice(0, visibleCardCount).map((item, idx) => (
              <CatalogCard
                key={item.id}
                item={item}
                lang={lang}
                sections={sections}
                onSelect={onSelectItem}
                eager={idx < 8}
              />
            ))}
          </div>
          {filteredItems.length > visibleCardCount && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisibleCardCount((c) => c + CARD_PAGE_STEP)}
                className="px-6 py-2.5 rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D] text-xs font-semibold text-[#F4F1EA] transition-colors cursor-pointer"
              >
                {lang === 'ar'
                  ? `عرض المزيد (${(filteredItems.length - visibleCardCount).toLocaleString('en-US')})`
                  : `Load more (${(filteredItems.length - visibleCardCount).toLocaleString('en-US')})`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
