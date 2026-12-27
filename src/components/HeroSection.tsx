import { ArrowDownLeft, ArrowDownRight } from 'lucide-react';
import { getText, UI_COPY } from '../data/i18n';
import type { CatalogItem, CategoryId, Language, PortalSection, SiteContent } from '../types/portal';
import { SmartSearchBar } from './SmartSearchBar';

interface HeroSectionProps {
  lang: Language;
  siteContent: SiteContent;
  items: CatalogItem[];
  sections: PortalSection[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectItem: (item: CatalogItem) => void;
  onJumpToCategory: (categoryId: CategoryId) => void;
}

export function HeroSection({
  lang,
  siteContent,
  items,
  sections,
  searchQuery,
  onSearchChange,
  onSelectItem,
  onJumpToCategory,
}: HeroSectionProps) {
  const t = UI_COPY[lang];
  const heroImg = siteContent.heroImageUrl || './assets/hero.webp';
  const title = getText(lang, siteContent.heroTitleAr, siteContent.heroTitleEn) || t.heroTitle;
  const subtitle =
    getText(lang, siteContent.heroSubtitleAr, siteContent.heroSubtitleEn) || t.heroSubtitle;
  const kicker = getText(lang, siteContent.heroKickerAr, siteContent.heroKickerEn) || t.heroKicker;
  const quickSections = sections.filter((s) => s.isVisible).slice(0, 6);

  return (
    <section className="relative z-20 border-b border-[#272930] bg-[#0B0C0E]">
      {/* Clipped photographic Los Santos sunset background */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
        <img
          src={heroImg}
          alt=""
          className="w-full h-full object-cover object-center opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0C0E]/65 via-[#0B0C0E]/75 to-[#0B0C0E]" />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-11 sm:pt-12 sm:pb-12">
        <div className="max-w-3xl mx-auto text-center space-y-5">
          <p className="text-xs font-semibold tracking-[0.18em] uppercase text-[#E89B2D]">
            {kicker}
          </p>

          <h1
            className="font-display-gta text-4xl sm:text-6xl font-extrabold text-[#F4F1EA] leading-[1.08]"
            style={{ textWrap: 'balance' }}
          >
            {title}
          </h1>

          <p className="text-base sm:text-lg text-[#A19E95] max-w-2xl mx-auto leading-relaxed">
            {subtitle}
          </p>

          <div className="max-w-2xl mx-auto pt-2 text-start">
            <SmartSearchBar
              lang={lang}
              query={searchQuery}
              onQueryChange={onSearchChange}
              items={items}
              sections={sections}
              placeholder={
                getText(
                  lang,
                  siteContent.heroSearchPlaceholderAr,
                  siteContent.heroSearchPlaceholderEn,
                ) || t.heroSearchPlaceholder
              }
              priorityNote={
                getText(lang, siteContent.priorityNoteAr, siteContent.priorityNoteEn) ||
                t.priorityNote
              }
              onSelectItem={onSelectItem}
              onSelectCategory={onJumpToCategory}
            />
          </div>

          {/* Quiet text quick-jumps — zero pill clutter */}
          {quickSections.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2 text-xs sm:text-sm text-[#A19E95]">
              {quickSections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => onJumpToCategory(sec.id)}
                  className="inline-flex items-center gap-1 hover:text-[#E89B2D] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {lang === 'ar' ? (
                    <ArrowDownLeft className="w-3.5 h-3.5 text-[#E89B2D]/70" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5 text-[#E89B2D]/70" />
                  )}
                  <span>{getText(lang, sec.shortAr || sec.labelAr, sec.shortEn || sec.labelEn)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
