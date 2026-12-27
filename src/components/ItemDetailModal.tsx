import { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, X } from 'lucide-react';
import { getText, SUBTYPE_LABELS, UI_COPY } from '../data/i18n';
import { copyTextSafe } from '../lib/clipboard';
import { formatShortDate, isValidSafeUrl } from '../lib/validation';
import { toRelativeAssetUrl } from '../config/worker';
import { trackItemDownload } from '../services/portalApi';
import type { CatalogItem, Language, PortalSection } from '../types/portal';
import { getDisplayImageUrl, resolveSectionMeta } from './CatalogCard';
import { ResilientImage } from './ResilientImage';

interface ItemDetailModalProps {
  item: CatalogItem | null;
  lang: Language;
  sections?: PortalSection[];
  onClose: () => void;
  onSelectShortcut?: (shortcut: string) => void;
}

export function ItemDetailModal({
  item,
  lang,
  sections,
  onClose,
}: ItemDetailModalProps) {
  const t = UI_COPY[lang];
  const [copiedTarget, setCopiedTarget] = useState<'cmd' | 'code' | 'id' | null>(null);

  useEffect(() => {
    setCopiedTarget(null);
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  const cat = resolveSectionMeta(item.category, sections);
  const safeExternalUrl = item.externalUrl && isValidSafeUrl(item.externalUrl) ? item.externalUrl : '';
  const safeSourcePageUrl = item.sourcePageUrl && isValidSafeUrl(item.sourcePageUrl) ? item.sourcePageUrl : '';
  const isSkinDownload = cat.itemTemplate === 'skin_image_id' || item.category === 'skins';
  const isIntroImageOnly = cat.itemTemplate === 'image_id' || item.category === 'images';
  const isMinimalImage = isSkinDownload || isIntroImageOnly;
  const rawSkinDownloadUrl = toRelativeAssetUrl(item.previewImageUrl);
  const skinDownloadUrl = rawSkinDownloadUrl && isValidSafeUrl(rawSkinDownloadUrl) ? rawSkinDownloadUrl : '#';

  const handleCopy = async (text: string, target: 'cmd' | 'code' | 'id') => {
    if (!text) return;
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 1800);
    }
  };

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
        {item.previewImageUrl && (
          <div className="relative aspect-[16/9] w-full bg-[#0B0C0E] overflow-hidden border-b border-[#272930]">
            <ResilientImage
              src={getDisplayImageUrl(item)}
              alt={getText(lang, item.titleAr, item.titleEn)}
              className={`w-full h-full ${isMinimalImage ? 'object-contain py-2' : 'object-cover'}`}
              fallbackLabel={getText(lang, item.titleAr, item.titleEn)}
              priority
            />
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

        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#A19E95] mb-2">
                <span className="text-[#E89B2D] font-semibold">
                  {getText(lang, cat.labelAr, cat.labelEn)}
                </span>
                {(() => {
                  const catLabel = getText(lang, cat.labelAr, cat.labelEn).trim().toLowerCase();
                  const subLabel = (SUBTYPE_LABELS[item.subType]?.[lang] || item.subType).trim();
                  const isRedundant =
                    !subLabel ||
                    item.subType === 'general' ||
                    subLabel.toLowerCase() === catLabel ||
                    subLabel.toLowerCase() === getText(lang, cat.shortAr, cat.shortEn).trim().toLowerCase();
                  if (isRedundant) return null;
                  return (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{subLabel}</span>
                    </>
                  );
                })()}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatShortDate(item.updatedAtMs, lang)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {item.viewsCount.toLocaleString()} {t.viewsLabel}
                </span>
              </div>
              {!isMinimalImage && getText(lang, item.titleAr, item.titleEn) && (
                <h2 className="text-2xl font-bold leading-snug">
                  {getText(lang, item.titleAr, item.titleEn)}
                </h2>
              )}
            </div>

            {!item.previewImageUrl && (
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

          {item.itemCodeId && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#272930] bg-[#0B0C0E]">
              <div className="flex items-center gap-2.5 text-sm">
                <span className="text-[#A19E95] text-xs font-medium">
                  {lang === 'ar' ? 'المعرّف' : 'ID'}
                </span>
                <span className="font-mono font-bold text-[#E89B2D] tabular-nums" dir="ltr">
                  #{item.itemCodeId}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy(item.itemCodeId || '', 'id')}
                className="inline-flex items-center gap-1.5 text-xs text-[#E89B2D] hover:text-[#F2AE4B] font-semibold"
              >
                {copiedTarget === 'id' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedTarget === 'id' ? t.copied : lang === 'ar' ? 'نسخ' : 'Copy'}
              </button>
            </div>
          )}

          {!isMinimalImage && getText(lang, item.summaryAr, item.summaryEn) && (
            <p className="text-sm sm:text-base text-[#A19E95] leading-relaxed">
              {getText(lang, item.summaryAr, item.summaryEn)}
            </p>
          )}

          {item.commandSyntax && (
            <div className="rounded-xl border border-[#272930] bg-[#0B0C0E] overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#272930] text-xs text-[#A19E95]">
                <span>{t.commandSyntax}</span>
                <button
                  type="button"
                  onClick={() => void handleCopy(item.commandSyntax, 'cmd')}
                  className="inline-flex items-center gap-1.5 text-[#E89B2D] hover:text-[#F2AE4B] font-medium transition-colors"
                >
                  {copiedTarget === 'cmd' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedTarget === 'cmd' ? t.copied : t.copyCommand}
                </button>
              </div>
              <pre
                dir="ltr"
                className="p-4 text-xs sm:text-sm font-mono text-[#F4F1EA] overflow-x-auto leading-relaxed"
              >
                <code>{item.commandSyntax}</code>
              </pre>
            </div>
          )}

          {item.codeSnippet && (
            <div className="rounded-xl border border-[#272930] bg-[#0B0C0E] overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#272930] text-xs text-[#A19E95]">
                <span>{lang === 'ar' ? 'الكود' : 'Code'}</span>
                <button
                  type="button"
                  onClick={() => void handleCopy(item.codeSnippet || '', 'code')}
                  className="inline-flex items-center gap-1.5 text-[#E89B2D] hover:text-[#F2AE4B] font-medium transition-colors"
                >
                  {copiedTarget === 'code' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedTarget === 'code'
                    ? t.copied
                    : lang === 'ar'
                      ? 'نسخ الكود'
                      : 'Copy Code'}
                </button>
              </div>
              <pre
                dir="ltr"
                className="p-4 text-xs sm:text-sm font-mono text-[#E89B2D]/95 overflow-x-auto leading-relaxed"
              >
                <code>{item.codeSnippet}</code>
              </pre>
            </div>
          )}

          {item.contentText && (
            <div className="text-sm text-[#F4F1EA]/90 leading-relaxed whitespace-pre-line border-t border-[#272930] pt-5">
              {item.contentText}
            </div>
          )}


          <div className="flex flex-wrap items-center justify-end gap-3 pt-5 border-t border-[#272930]">
            <div className="flex flex-wrap items-center gap-3">
              {safeSourcePageUrl && !isIntroImageOnly && (
                <a
                  href={safeSourcePageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#272930] hover:border-[#E89B2D]/60 text-sm text-[#F4F1EA] hover:bg-[#1B1D21] transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4 text-[#E89B2D]" />
                  {lang === 'ar'
                    ? item.category === 'mods'
                      ? 'صفحة المود'
                      : item.category === 'maps'
                        ? 'صفحة الماب'
                        : 'صفحة المصدر'
                    : item.category === 'mods'
                      ? 'Mod Page'
                      : item.category === 'maps'
                        ? 'Map Page'
                        : 'Source Page'}
                </a>
              )}
              {isSkinDownload && item.previewImageUrl ? (
                <a
                  href={skinDownloadUrl}
                  download
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-bold transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  {lang === 'ar' ? 'تحميل الصورة' : 'Download Image'}
                </a>
              ) : safeExternalUrl && !isIntroImageOnly ? (
                <a
                  href={safeExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void trackItemDownload(item.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {safeSourcePageUrl ? <Download className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
                  {safeSourcePageUrl
                    ? lang === 'ar'
                      ? item.category === 'mods'
                        ? 'تحميل المود'
                        : item.category === 'maps'
                          ? 'تحميل الماب'
                          : 'تحميل'
                      : item.category === 'mods'
                        ? 'Download Mod'
                        : item.category === 'maps'
                          ? 'Download Map'
                          : 'Download'
                    : cat.storageType === 'external_image'
                      ? t.viewFullImage
                      : t.openDownload}
                </a>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-[#272930] text-sm text-[#F4F1EA] hover:bg-[#1B1D21] transition-colors whitespace-nowrap"
              >
                {t.close}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
