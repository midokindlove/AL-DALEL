import { useEffect } from 'react';
import { X } from 'lucide-react';
import { getText, UI_COPY } from '../data/i18n';
import { formatShortDate } from '../lib/validation';
import type { CustomPage, Language } from '../types/portal';
import { ResilientImage } from './ResilientImage';

interface CustomPageModalProps {
  page: CustomPage | null;
  lang: Language;
  onClose: () => void;
}

export function CustomPageModal({ page, lang, onClose }: CustomPageModalProps) {
  const t = UI_COPY[lang];

  useEffect(() => {
    if (!page) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [page, onClose]);

  if (!page) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4 safe-pb-modal"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto scroll-thin scroll-momentum rounded-2xl border border-[#272930] bg-[#141518] text-[#F4F1EA]"
        onClick={(e) => e.stopPropagation()}
      >
        {page.coverImageUrl && (
          <div className="relative aspect-[16/7] w-full overflow-hidden border-b border-[#272930]">
            <ResilientImage
              src={page.coverImageUrl}
              alt={getText(lang, page.titleAr, page.titleEn)}
              className="w-full h-full object-cover"
              fallbackLabel={getText(lang, page.titleAr, page.titleEn)}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#141518] via-black/30 to-transparent" />
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="absolute top-4 end-4 p-2 rounded-full bg-black/70 text-[#F4F1EA] hover:bg-[#E89B2D] hover:text-[#0B0C0E] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}

        <article className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-[#A19E95] mb-2 tabular-nums">
                {formatShortDate(page.updatedAtMs, lang)}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold leading-snug">
                {getText(lang, page.titleAr, page.titleEn)}
              </h2>
            </div>
            {!page.coverImageUrl && (
              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="p-2 rounded-lg text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21] transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="text-sm sm:text-base text-[#F4F1EA]/90 leading-[1.85] whitespace-pre-line border-t border-[#272930] pt-5">
            {getText(lang, page.bodyAr, page.bodyEn)}
          </div>
        </article>
      </div>
    </div>
  );
}
