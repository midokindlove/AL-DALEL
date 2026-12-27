import { getText, UI_COPY } from '../data/i18n';
import { isValidSafeUrl } from '../lib/validation';
import type { Language, SiteContent } from '../types/portal';

interface FooterProps {
  lang: Language;
  siteContent: SiteContent;
  discordInviteUrl?: string;
  onNavigateHome: () => void;
  onNavigateBlog: () => void;
  onJumpToDirectory: () => void;
}

export function Footer({
  lang,
  siteContent,
  discordInviteUrl,
  onNavigateHome,
  onNavigateBlog,
  onJumpToDirectory,
}: FooterProps) {
  const t = UI_COPY[lang];
  const tagline =
    getText(lang, siteContent.footerTaglineAr, siteContent.footerTaglineEn) || t.footerTagline;
  const safeInvite = discordInviteUrl && isValidSafeUrl(discordInviteUrl) ? discordInviteUrl : '';

  return (
    <footer className="border-t border-[#272930] bg-[#0B0C0E] safe-pb">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-center justify-between gap-5 text-xs text-[#A19E95]">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-sm bg-[#E89B2D]" aria-hidden="true" />
          <span className="font-semibold text-[#F4F1EA]">{tagline}</span>
        </div>

        <nav
          aria-label={lang === 'ar' ? 'روابط التذييل' : 'Footer links'}
          className="flex flex-wrap items-center justify-center gap-5"
        >
          <button
            type="button"
            onClick={onNavigateHome}
            className="hover:text-[#F4F1EA] transition-colors cursor-pointer"
          >
            {lang === 'ar' ? 'الرئيسية' : 'Home'}
          </button>
          <button
            type="button"
            onClick={onJumpToDirectory}
            className="hover:text-[#F4F1EA] transition-colors cursor-pointer"
          >
            {lang === 'ar' ? 'الأقسام' : 'Directory'}
          </button>
          <button
            type="button"
            onClick={onNavigateBlog}
            className="hover:text-[#F4F1EA] transition-colors cursor-pointer"
          >
            {lang === 'ar' ? 'المدونة' : 'Blog'}
          </button>
          {safeInvite && (
            <a
              href={safeInvite}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#F4F1EA] transition-colors"
            >
              Discord
            </a>
          )}
        </nav>

        <p className="tabular-nums text-[#7D7B74]">
          © {new Date().getFullYear()} {getText(lang, siteContent.brandAr, siteContent.brandEn) || t.brand}
        </p>
      </div>
    </footer>
  );
}
