import { useEffect, useState } from 'react';
import { Globe, LogIn, Menu, Shield, X } from 'lucide-react';
import { getText, UI_COPY } from '../data/i18n';
import { isValidSafeUrl } from '../lib/validation';
import type { CustomPage, DiscordUserProfile, Language, SiteContent } from '../types/portal';

export type ActiveView = 'home' | 'blog' | 'admin';

interface NavbarProps {
  lang: Language;
  activeView: ActiveView;
  siteContent: SiteContent;
  navCustomPages: CustomPage[];
  discordUser: DiscordUserProfile | null;
  discordInviteUrl?: string;
  isStaff: boolean;
  onNavigateHome: () => void;
  onJumpToDirectory: () => void;
  onNavigateBlog: () => void;
  onOpenAdmin: () => void;
  onOpenAuth: () => void;
  onOpenCustomPage: (page: CustomPage) => void;
  onToggleLang: () => void;
}

export function Navbar({
  lang,
  activeView,
  siteContent,
  navCustomPages,
  discordUser,
  discordInviteUrl,
  isStaff,
  onNavigateHome,
  onJumpToDirectory,
  onNavigateBlog,
  onOpenAdmin,
  onOpenAuth,
  onOpenCustomPage,
  onToggleLang,
}: NavbarProps) {
  const t = UI_COPY[lang];
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const brand = getText(lang, siteContent.brandAr, siteContent.brandEn) || t.brand;
  const safeInvite = discordInviteUrl && isValidSafeUrl(discordInviteUrl) ? discordInviteUrl : '';

  const navLinkCls = (isActive: boolean) =>
    `relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      isActive
        ? 'text-[#F4F1EA] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#E89B2D]'
        : 'text-[#A19E95] hover:text-[#F4F1EA]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-[#272930]/80 bg-[#0B0C0E]/92 backdrop-blur-md safe-pt">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onNavigateHome();
          }}
          className="inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-sm bg-[#E89B2D] shrink-0" aria-hidden="true" />
          <span className="font-display-gta text-xl font-extrabold tracking-wide text-[#F4F1EA]">
            {brand}
          </span>
        </button>

        {/* Zone 2: Primary Text Links (Desktop) */}
        <nav
          aria-label={lang === 'ar' ? 'التنقل الرئيسي' : 'Main navigation'}
          className="hidden md:flex items-center gap-7"
        >
          <button type="button" onClick={onNavigateHome} className={navLinkCls(activeView === 'home')}>
            {lang === 'ar' ? 'الرئيسية' : 'Home'}
          </button>
          <button type="button" onClick={onJumpToDirectory} className={navLinkCls(false)}>
            {lang === 'ar' ? 'الأقسام' : 'Directory'}
          </button>
          <button type="button" onClick={onNavigateBlog} className={navLinkCls(activeView === 'blog')}>
            {lang === 'ar' ? 'المدونة' : 'Blog'}
          </button>
          {navCustomPages.slice(0, 2).map((page) => (
            <button
              key={page.id}
              type="button"
              onClick={() => onOpenCustomPage(page)}
              className={navLinkCls(false)}
            >
              {getText(lang, page.titleAr, page.titleEn)}
            </button>
          ))}
        </nav>

        {/* Zone 3: Compact Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {isStaff && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'admin'
                  ? 'bg-[#E89B2D] text-[#0B0C0E]'
                  : 'border border-[#E89B2D]/40 bg-[#E89B2D]/10 text-[#F2AE4B] hover:bg-[#E89B2D]/20'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              {t.adminPanel}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleLang}
            aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-[#272930] hover:border-[#E89B2D]/60 text-xs font-semibold text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#A19E95]" />
            <span>{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAuth}
            aria-label={
              discordUser
                ? discordUser.globalName
                : lang === 'ar'
                  ? 'دخول الإدارة'
                  : 'Staff Login'
            }
            className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-[#141518] border border-[#272930] hover:border-[#E89B2D]/60 text-xs font-semibold text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {discordUser ? (
              <>
                {discordUser.avatarUrl ? (
                  <img
                    src={discordUser.avatarUrl}
                    alt={discordUser.username}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-full bg-[#E89B2D]/20 text-[#E89B2D] flex items-center justify-center text-[10px] font-bold shrink-0">
                    {discordUser.username.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden sm:inline max-w-[100px] truncate">
                  {discordUser.globalName}
                </span>
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5 text-[#E89B2D]" />
                <span className="hidden sm:inline">
                  {lang === 'ar' ? 'دخول الإدارة' : 'Staff Login'}
                </span>
              </>
            )}
          </button>

          {(navCustomPages.length > 0 || safeInvite || isStaff) && (
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? t.close : lang === 'ar' ? 'المزيد' : 'More'}
              aria-expanded={mobileOpen}
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#272930] text-[#F4F1EA] hover:border-[#E89B2D]/60 transition-colors shrink-0 cursor-pointer"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Always-visible primary links bar on mobile (never gated behind login or menu) */}
      <nav
        aria-label={lang === 'ar' ? 'روابط الهيدر' : 'Header links'}
        className="md:hidden border-t border-[#272930]/60 bg-[#0B0C0E]/95"
      >
        <div className="px-4 h-10 flex items-center justify-center gap-7">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onNavigateHome();
            }}
            className={`relative h-full inline-flex items-center text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeView === 'home'
                ? 'text-[#F4F1EA] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#E89B2D]'
                : 'text-[#A19E95] hover:text-[#F4F1EA]'
            }`}
          >
            {lang === 'ar' ? 'الرئيسية' : 'Home'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onJumpToDirectory();
            }}
            className="relative h-full inline-flex items-center text-xs font-semibold text-[#A19E95] hover:text-[#F4F1EA] whitespace-nowrap transition-colors cursor-pointer"
          >
            {lang === 'ar' ? 'الأقسام' : 'Directory'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onNavigateBlog();
            }}
            className={`relative h-full inline-flex items-center text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeView === 'blog'
                ? 'text-[#F4F1EA] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#E89B2D]'
                : 'text-[#A19E95] hover:text-[#F4F1EA]'
            }`}
          >
            {lang === 'ar' ? 'المدونة' : 'Blog'}
          </button>
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#272930] bg-[#0B0C0E] px-4 py-4 space-y-1">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onNavigateHome();
            }}
            className={`w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium ${
              activeView === 'home'
                ? 'bg-[#141518] text-[#E89B2D]'
                : 'text-[#F4F1EA] hover:bg-[#141518]'
            }`}
          >
            {lang === 'ar' ? 'الرئيسية' : 'Home'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onJumpToDirectory();
            }}
            className="w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium text-[#F4F1EA] hover:bg-[#141518]"
          >
            {lang === 'ar' ? 'الأقسام' : 'Directory'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onNavigateBlog();
            }}
            className={`w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium ${
              activeView === 'blog'
                ? 'bg-[#141518] text-[#E89B2D]'
                : 'text-[#F4F1EA] hover:bg-[#141518]'
            }`}
          >
            {lang === 'ar' ? 'المدونة' : 'Blog'}
          </button>
          {navCustomPages.map((page) => (
            <button
              key={page.id}
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenCustomPage(page);
              }}
              className="w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium text-[#F4F1EA] hover:bg-[#141518]"
            >
              {getText(lang, page.titleAr, page.titleEn)}
            </button>
          ))}
          {isStaff && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAdmin();
              }}
              className="w-full text-start px-3 py-2.5 rounded-lg text-sm font-semibold text-[#E89B2D] hover:bg-[#141518] flex items-center gap-2"
            >
              <Shield className="w-4 h-4" />
              {t.adminPanel}
            </button>
          )}
          {safeInvite && (
            <a
              href={safeInvite}
              target="_blank"
              rel="noopener noreferrer"
              className="block w-full text-start px-3 py-2.5 rounded-lg text-sm font-medium text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#141518]"
            >
              {lang === 'ar' ? 'سيرفر Discord' : 'Discord Server'}
            </a>
          )}
        </div>
      )}
    </header>
  );
}
