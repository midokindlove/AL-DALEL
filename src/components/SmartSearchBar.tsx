import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUpLeft, ArrowUpRight, Search, X } from 'lucide-react';
import { getText, UI_COPY } from '../data/i18n';
import { matchesTokenGroups, normalizeSearchText, tokenizeSearchGroups } from '../lib/search';
import type { CatalogItem, CategoryId, Language, PortalSection } from '../types/portal';
import { resolveSectionMeta } from './CatalogCard';

interface SmartSearchBarProps {
  lang: Language;
  query: string;
  onQueryChange: (q: string) => void;
  items: CatalogItem[];
  sections?: PortalSection[];
  placeholder?: string;
  priorityNote?: string;
  onSelectItem: (item: CatalogItem) => void;
  onSelectCategory?: (category: CategoryId) => void;
  compact?: boolean;
}

export function SmartSearchBar({
  lang,
  query,
  onQueryChange,
  items,
  sections,
  placeholder,
  priorityNote,
  onSelectItem,
  compact = false,
}: SmartSearchBarProps) {
  const t = UI_COPY[lang];
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const deferredQuery = useDeferredValue(query);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setActiveIndex(-1);
  }, [deferredQuery]);

  const indexedItems = useMemo(() => {
    const secMap = new Map((sections || []).map((s) => [s.id, s]));
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item.isPublished) continue;
      const dynamicSec = secMap.get(item.category);
      const cat = resolveSectionMeta(item.category, sections);
      const shortcutsNorm = (item.shortcuts || []).map((s) =>
        normalizeSearchText(s).replace(/^\/+/, ''),
      );
      let basePriority = item.searchPriority + (dynamicSec ? dynamicSec.searchBoost : 0);
      if (!dynamicSec && item.category === 'commands') basePriority += 25;
      if (cat.storageType === 'external_image' && item.subType === 'intro') basePriority += 14;
      const title = normalizeSearchText(`${item.titleAr} ${item.titleEn}`);
      const summary = normalizeSearchText(`${item.summaryAr} ${item.summaryEn}`);
      const syntax = normalizeSearchText(`${item.commandSyntax} ${item.codeSnippet || ''}`);
      const codeId = (item.itemCodeId || '').toLowerCase();
      const tags = normalizeSearchText(item.tags.join(' '));
      const catStr = normalizeSearchText(
        `${cat.labelAr} ${cat.labelEn} ${item.category} ${item.subType}`,
      );
      const combined = `${title} ${syntax} ${codeId} ${tags} ${catStr} ${summary} ${shortcutsNorm.join(' ')}`;
      out.push({
        item,
        basePriority,
        title,
        summary,
        syntax,
        codeId,
        tags,
        catStr,
        combined,
        shortcutsNorm,
      });
    }
    return out;
  }, [items, sections]);

  const suggestions = useMemo(() => {
    if (!focused) return [];
    const groups = tokenizeSearchGroups(deferredQuery);
    const qNorm = normalizeSearchText(deferredQuery).replace(/^\/+/, '');
    const scored: { item: CatalogItem; score: number }[] = [];

    for (let i = 0; i < indexedItems.length; i++) {
      const entry = indexedItems[i];
      if (groups.length === 0) {
        scored.push({ item: entry.item, score: entry.basePriority });
        continue;
      }

      if (!matchesTokenGroups(entry.combined, groups)) continue;

      let match = 20;
      if (qNorm && entry.shortcutsNorm.some((s) => s === qNorm)) match += 240;
      else if (qNorm && entry.shortcutsNorm.some((s) => s.startsWith(qNorm))) match += 150;
      else if (qNorm && entry.shortcutsNorm.some((s) => s.includes(qNorm))) match += 90;
      if (qNorm && entry.codeId && entry.codeId === qNorm) match += 160;
      else if (qNorm && entry.codeId && entry.codeId.includes(qNorm)) match += 55;
      if (qNorm && entry.title.includes(qNorm)) match += 60;
      if (qNorm && entry.syntax.includes(qNorm)) match += 50;
      if (qNorm && entry.tags.includes(qNorm)) match += 40;
      if (qNorm && entry.catStr.includes(qNorm)) match += 25;
      scored.push({ item: entry.item, score: entry.basePriority + match });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 10);
  }, [focused, indexedItems, deferredQuery]);

  const hasQuery = Boolean(query.trim());
  const showDropdown = focused && (suggestions.length > 0 || hasQuery);
  const resolvedPlaceholder = placeholder || t.heroSearchPlaceholder;
  const resolvedPriorityNote = priorityNote || t.priorityNote;

  const jumpToDirectory = () => {
    setFocused(false);
    setActiveIndex(-1);
    const el = document.getElementById('directory');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        className={`flex items-center gap-3 rounded-xl border transition-colors bg-[#141518] ${
          focused ? 'border-[#E89B2D] shadow-[0_0_0_3px_rgba(232,155,45,0.12)]' : 'border-[#272930]'
        } ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}`}
      >
        <Search className="w-5 h-5 text-[#E89B2D] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          role="combobox"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            onQueryChange(e.target.value);
            if (!focused) setFocused(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setFocused(false);
              setActiveIndex(-1);
            } else if (e.key === 'ArrowDown' && suggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % suggestions.length);
            } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
            } else if (e.key === 'Enter') {
              if (activeIndex >= 0 && suggestions[activeIndex]) {
                e.preventDefault();
                onSelectItem(suggestions[activeIndex].item);
                setFocused(false);
                setActiveIndex(-1);
              } else {
                jumpToDirectory();
              }
            }
          }}
          placeholder={resolvedPlaceholder}
          aria-label={resolvedPlaceholder}
          className="w-full bg-transparent text-[#F4F1EA] placeholder:text-[#A19E95] text-sm sm:text-base focus:outline-none focus-visible:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              onQueryChange('');
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            aria-label={t.resetFilters}
            className="p-1 rounded-md text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          role="listbox"
          className="absolute inset-x-0 top-full mt-2 z-50 rounded-xl border border-[#272930] bg-[#141518] shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-[#272930] flex items-center justify-between gap-2 text-xs text-[#A19E95]">
            <span>{hasQuery ? t.suggestionsTitle : resolvedPriorityNote}</span>
            {suggestions.length > 0 && (
              <span className="tabular-nums text-[11px] text-[#7D7B74]">
                {suggestions.length}
              </span>
            )}
          </div>

          {suggestions.length === 0 ? (
            <div className="px-4 py-6 text-center space-y-2">
              <p className="text-sm text-[#A19E95]">{t.noResults}</p>
              <button
                type="button"
                onClick={jumpToDirectory}
                className="text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] cursor-pointer"
              >
                {lang === 'ar'
                  ? 'ابحث في الأبجكتات وجميع الأقسام'
                  : 'Search inside Objects & all sections'}
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#272930]/80 max-h-[340px] overflow-y-auto scroll-thin">
              {suggestions.map(({ item }, idx) => {
                const cat = resolveSectionMeta(item.category, sections);
                const rawTitle = getText(lang, item.titleAr, item.titleEn);
                const displayTitle =
                  rawTitle ||
                  (item.commandSyntax
                    ? item.commandSyntax.split('\n')[0]
                    : getText(lang, item.summaryAr, item.summaryEn) ||
                      (item.itemCodeId
                        ? `#${item.itemCodeId}`
                        : getText(lang, cat.labelAr, cat.labelEn)));

                const catLabel = getText(lang, cat.labelAr, cat.labelEn);
                const detailText =
                  rawTitle && item.commandSyntax
                    ? item.commandSyntax.split('\n')[0]
                    : getText(lang, item.summaryAr, item.summaryEn);

                const isHighlighted = idx === activeIndex;

                return (
                  <li key={item.id} role="option" aria-selected={isHighlighted}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelectItem(item);
                        setFocused(false);
                        setActiveIndex(-1);
                      }}
                      className={`w-full text-start px-4 py-3 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                        isHighlighted ? 'bg-[#1B1D21]' : 'hover:bg-[#1B1D21]/80'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-sm font-semibold text-[#F4F1EA] truncate text-start">
                          <span dir="auto">{displayTitle}</span>
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-[#A19E95] min-w-0">
                          <span className="text-[#E89B2D]/90 font-medium shrink-0">
                            {catLabel}
                          </span>
                          {item.itemCodeId && (
                            <>
                              <span aria-hidden="true" className="shrink-0">·</span>
                              <span dir="ltr" className="font-mono text-[#D5D1C7] shrink-0">
                                #{item.itemCodeId}
                              </span>
                            </>
                          )}
                          {detailText && (
                            <>
                              <span aria-hidden="true" className="shrink-0">·</span>
                              <span className="truncate">
                                <span dir="auto">{detailText}</span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      {lang === 'ar' ? (
                        <ArrowUpLeft className="w-4 h-4 text-[#E89B2D] shrink-0" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-[#E89B2D] shrink-0" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {hasQuery && suggestions.length > 0 && (
            <button
              type="button"
              onClick={jumpToDirectory}
              className="w-full px-4 py-2.5 border-t border-[#272930] bg-[#0B0C0E]/70 hover:bg-[#1B1D21] text-xs font-semibold text-[#E89B2D] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar' ? 'عرض جميع النتائج في الأقسام' : 'View all results in directory'}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
