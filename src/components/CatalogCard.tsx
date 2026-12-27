import { memo, useState } from 'react';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';
import { CATEGORY_META, getText, SUBTYPE_LABELS, UI_COPY } from '../data/i18n';
import { copyTextSafe } from '../lib/clipboard';
import { formatShortDate, isValidSafeUrl } from '../lib/validation';
import { toRelativeAssetUrl } from '../config/worker';
import { trackItemDownload } from '../services/portalApi';
import type { CatalogItem, Language, PortalSection } from '../types/portal';
import { ResilientImage } from './ResilientImage';

interface CatalogCardProps {
  item: CatalogItem;
  lang: Language;
  sections?: PortalSection[];
  onSelect: (item: CatalogItem) => void;
  onSelectShortcut?: (shortcut: string) => void;
  priority?: boolean;
  eager?: boolean;
}

export function getDisplayImageUrl(item: CatalogItem): string {
  return item.previewImageUrl || '';
}

export function resolveSectionMeta(categoryId: string, sections?: PortalSection[]) {
  const dynamic = sections?.find((s) => s.id === categoryId);
  if (dynamic) {
    return {
      labelAr: dynamic.labelAr,
      labelEn: dynamic.labelEn,
      shortAr: dynamic.shortAr || dynamic.labelAr,
      shortEn: dynamic.shortEn || dynamic.labelEn,
      storageAr: dynamic.storageLabelAr,
      storageEn: dynamic.storageLabelEn,
      storageType: dynamic.storageType,
      itemTemplate: dynamic.itemTemplate,
    };
  }
  const fallback = CATEGORY_META[categoryId];
  if (fallback) {
    return {
      labelAr: fallback.labelAr,
      labelEn: fallback.labelEn,
      shortAr: fallback.shortAr,
      shortEn: fallback.shortEn,
      storageAr: fallback.storageAr,
      storageEn: fallback.storageEn,
      storageType:
        categoryId === 'commands'
          ? ('text' as const)
          : categoryId === 'images' ||
              categoryId === 'skins' ||
              categoryId === 'vehicles' ||
              categoryId === 'objects'
            ? ('external_image' as const)
            : ('external_link' as const),
      itemTemplate:
        categoryId === 'commands'
          ? ('commands' as const)
          : categoryId === 'images' || categoryId === 'vehicles' || categoryId === 'objects'
            ? ('image_id' as const)
            : categoryId === 'skins'
              ? ('skin_image_id' as const)
              : ('file_download' as const),
    };
  }
  return {
    labelAr: categoryId,
    labelEn: categoryId,
    shortAr: categoryId,
    shortEn: categoryId,
    storageAr: 'محتوى خارجي',
    storageEn: 'External content',
    storageType: 'external_link' as const,
    itemTemplate: 'file_download' as const,
  };
}

function CommandRowInner({
  item,
  lang,
}: {
  item: CatalogItem;
  lang: Language;
}) {
  const [copied, setCopied] = useState(false);
  const commandText = item.commandSyntax || item.codeSnippet || '';
  const descriptionText =
    getText(lang, item.summaryAr, item.summaryEn) ||
    getText(lang, item.titleAr, item.titleEn) ||
    item.contentText;

  const copyValue =
    item.category === 'rules' && commandText && descriptionText
      ? `${commandText}: ${descriptionText}`
      : commandText;

  const handleCopy = async () => {
    if (!copyValue) return;
    const ok = await copyTextSafe(copyValue);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <tr className="flex sm:table-row items-center justify-between gap-3 px-4 py-2.5 sm:p-0 border-b border-[#272930] last:border-b-0 hover:bg-[#1B1D21]/80 transition-colors">
      <td className="hidden sm:table-cell align-middle py-2.5 ps-3.5 pe-3 w-px">
        <code
          dir="auto"
          className={`inline-block font-mono text-[13px] font-bold text-[#E89B2D] bg-[#0B0C0E] border border-[#272930] px-2.5 py-1 rounded-md ${
            commandText.length > 26
              ? 'whitespace-normal break-all max-w-[190px]'
              : 'whitespace-nowrap'
          }`}
        >
          {commandText}
        </code>
      </td>
      <td className="hidden sm:table-cell align-middle py-2.5 ps-0 pe-3 text-sm text-[#F4F1EA] leading-snug">
        {descriptionText}
      </td>
      <td className="hidden sm:table-cell align-middle py-2.5 ps-2 pe-3.5 whitespace-nowrap w-px text-end">
        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={!commandText}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
            copied
              ? 'bg-[#3B8A57] text-white'
              : 'bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}</span>
        </button>
      </td>

      {/* Mobile stacked layout */}
      <td className="sm:hidden min-w-0 flex-1 space-y-1 p-0">
        <code
          dir="auto"
          className="inline-block font-mono text-[13px] font-bold text-[#E89B2D] bg-[#0B0C0E] border border-[#272930] px-2.5 py-1 rounded-md break-all max-w-full"
        >
          {commandText}
        </code>
        <p className="text-sm text-[#F4F1EA] leading-snug">{descriptionText}</p>
      </td>
      <td className="sm:hidden shrink-0 p-0">
        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={!commandText}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
            copied
              ? 'bg-[#3B8A57] text-white'
              : 'bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E]'
          }`}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : lang === 'ar' ? 'نسخ' : 'Copy'}</span>
        </button>
      </td>
    </tr>
  );
}

export const CommandList = memo(function CommandList({
  items,
  lang,
}: {
  items: CatalogItem[];
  lang: Language;
}) {
  if (items.length === 0) return null;

  if (items.length === 1) {
    return (
      <div className="w-full max-w-2xl rounded-xl border border-[#272930] bg-[#141518] overflow-hidden">
        <table className="w-full border-collapse">
          <tbody className="block sm:table-row-group">
            <CommandRowInner item={items[0]} lang={lang} />
          </tbody>
        </table>
      </div>
    );
  }

  const mid = Math.ceil(items.length / 2);
  const firstHalf = items.slice(0, mid);
  const secondHalf = items.slice(mid);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 lg:gap-4 items-start">
      <div className="w-full rounded-t-xl lg:rounded-xl border border-[#272930] bg-[#141518] overflow-hidden">
        <table className="w-full border-collapse">
          <tbody className="block sm:table-row-group">
            {firstHalf.map((item) => (
              <CommandRowInner key={item.id} item={item} lang={lang} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="w-full rounded-b-xl lg:rounded-xl border border-t-0 lg:border-t border-[#272930] bg-[#141518] overflow-hidden">
        <table className="w-full border-collapse">
          <tbody className="block sm:table-row-group">
            {secondHalf.map((item) => (
              <CommandRowInner key={item.id} item={item} lang={lang} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});

export const CatalogCard = memo(function CatalogCard({
  item,
  lang,
  sections,
  onSelect,
  priority = false,
  eager = false,
}: CatalogCardProps) {
  const t = UI_COPY[lang];
  const [copiedMode, setCopiedMode] = useState<'cmd' | 'id' | null>(null);
  const cat = resolveSectionMeta(item.category, sections);
  const safeExternalUrl = item.externalUrl && isValidSafeUrl(item.externalUrl) ? item.externalUrl : '';
  const safeSourcePageUrl = item.sourcePageUrl && isValidSafeUrl(item.sourcePageUrl) ? item.sourcePageUrl : '';

  const isSkinDownload = cat.itemTemplate === 'skin_image_id' || item.category === 'skins';
  const isIntroImageOnly = cat.itemTemplate === 'image_id' || item.category === 'images';
  const isMinimalImageCard = isSkinDownload || isIntroImageOnly;

  const primaryCopyText = item.commandSyntax || item.codeSnippet || '';
  const hasCopyableText = Boolean(primaryCopyText);
  const rawSkinDownloadUrl = toRelativeAssetUrl(item.previewImageUrl);
  const skinDownloadUrl = rawSkinDownloadUrl && isValidSafeUrl(rawSkinDownloadUrl) ? rawSkinDownloadUrl : '#';

  const handleCopy = async (e: React.MouseEvent, text: string, mode: 'cmd' | 'id') => {
    e.stopPropagation();
    if (!text) return;
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 1600);
    }
  };

  // Minimal clean card for Intros (image + visible ID) and Skins (image + visible ID + direct image download)
  if (isMinimalImageCard) {
    const altLabel =
      item.itemCodeId
        ? `${getText(lang, cat.shortAr, cat.shortEn)} ID ${item.itemCodeId}`
        : getText(lang, item.titleAr, item.titleEn) || getText(lang, cat.shortAr, cat.shortEn);
    return (
      <article
        onClick={() => onSelect(item)}
        className="group flex flex-col h-full rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D]/60 transition-colors overflow-hidden cursor-pointer"
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0B0C0E] border-b border-[#272930]">
          <ResilientImage
            src={getDisplayImageUrl(item)}
            alt={altLabel}
            className={`w-full h-full ${isSkinDownload || item.category === 'objects' ? 'object-contain py-1.5' : 'object-cover'} transition-transform duration-300 group-hover:scale-[1.03]`}
            fallbackLabel={altLabel}
            priority={priority}
            eager={eager}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
          {item.itemCodeId && (
            <span
              dir="ltr"
              className="absolute bottom-3 start-3 px-2.5 py-1 rounded-lg bg-black/85 border border-[#E89B2D]/50 font-mono text-sm font-bold text-[#E89B2D] tabular-nums shadow"
            >
              #{item.itemCodeId}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3 mt-auto">
          <span className="text-xs font-medium text-[#A19E95] truncate">
            {getText(lang, cat.shortAr, cat.shortEn)}
          </span>

          {isSkinDownload && item.previewImageUrl ? (
            <a
              href={skinDownloadUrl}
              download
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'تحميل' : 'Download'}
            </a>
          ) : item.itemCodeId ? (
            <button
              type="button"
              onClick={(e) => void handleCopy(e, item.itemCodeId || '', 'id')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] transition-colors whitespace-nowrap shrink-0"
            >
              {copiedMode === 'id' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedMode === 'id' ? t.copied : lang === 'ar' ? 'نسخ' : 'Copy'}
            </button>
          ) : (
            <span className="text-xs font-medium text-[#E89B2D] whitespace-nowrap shrink-0">
              {t.details}
            </span>
          )}
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={() => onSelect(item)}
      className="group flex flex-col h-full rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D]/60 transition-colors overflow-hidden cursor-pointer"
    >
      {item.previewImageUrl ? (
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0B0C0E] border-b border-[#272930]">
          <ResilientImage
            src={getDisplayImageUrl(item)}
            alt={getText(lang, item.titleAr, item.titleEn)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            fallbackLabel={getText(lang, item.titleAr, item.titleEn)}
            priority={priority}
            eager={eager}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
        </div>
      ) : (
        <div
          dir="ltr"
          className="px-4 py-3.5 bg-[#0B0C0E] border-b border-[#272930] font-mono text-xs text-[#F4F1EA]/90 overflow-hidden"
        >
          <p className="line-clamp-3 whitespace-pre-wrap leading-relaxed text-[#E89B2D]/95">
            {item.commandSyntax || item.codeSnippet || getText(lang, cat.storageAr, cat.storageEn)}
          </p>
        </div>
      )}

      <div className="flex flex-col flex-1 p-5 gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#A19E95]">
          <span className="text-[#E89B2D] font-semibold">
            {getText(lang, cat.shortAr, cat.shortEn)}
          </span>
          {item.itemCodeId && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#F4F1EA] tabular-nums" dir="ltr">
                #{item.itemCodeId}
              </span>
            </>
          )}
          {(() => {
            const catShort = getText(lang, cat.shortAr, cat.shortEn).trim().toLowerCase();
            const catFull = getText(lang, cat.labelAr, cat.labelEn).trim().toLowerCase();
            const subLabel = (SUBTYPE_LABELS[item.subType]?.[lang] || item.subType).trim();
            const isRedundant =
              !subLabel ||
              item.subType === 'general' ||
              item.subType === 'map' ||
              item.subType === 'skin' ||
              subLabel.toLowerCase() === catShort ||
              subLabel.toLowerCase() === catFull;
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
        </div>

        {getText(lang, item.titleAr, item.titleEn) ? (
          <>
            <h3 className="text-base font-bold text-[#F4F1EA] leading-snug group-hover:text-[#E89B2D] transition-colors">
              {getText(lang, item.titleAr, item.titleEn)}
            </h3>
            <p className="text-sm text-[#A19E95] leading-relaxed line-clamp-2 flex-1">
              {getText(lang, item.summaryAr, item.summaryEn) || item.contentText}
            </p>
          </>
        ) : (
          <p className="text-sm font-medium text-[#F4F1EA] leading-relaxed line-clamp-3 flex-1 group-hover:text-[#E89B2D] transition-colors">
            {getText(lang, item.summaryAr, item.summaryEn) || item.contentText}
          </p>
        )}


        <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#272930] mt-auto">
          {safeSourcePageUrl && safeExternalUrl ? (
            <>
              <a
                href={safeSourcePageUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A19E95] hover:text-[#F4F1EA] transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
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
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.stopPropagation();
                  void trackItemDownload(item.id);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {lang === 'ar'
                  ? item.category === 'mods'
                    ? 'تحميل المود'
                    : item.category === 'maps'
                      ? 'تحميل الماب'
                      : 'تحميل'
                  : item.category === 'mods'
                    ? 'Download Mod'
                    : item.category === 'maps'
                      ? 'Download Map'
                      : 'Download'}
              </a>
            </>
          ) : (
            <>
              <span className="text-xs text-[#A19E95] tabular-nums">
                {item.viewsCount.toLocaleString()} {t.viewsLabel}
              </span>

              {(cat.storageType === 'text' || hasCopyableText) && hasCopyableText ? (
                <button
                  type="button"
                  onClick={(e) => void handleCopy(e, primaryCopyText, 'cmd')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E89B2D] hover:text-[#F2AE4B] transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedMode === 'cmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedMode === 'cmd'
                    ? t.copied
                    : item.commandSyntax
                      ? t.copyCommand
                      : lang === 'ar'
                        ? 'نسخ الكود'
                        : 'Copy Code'}
                </button>
              ) : safeExternalUrl ? (
                <a
                  href={safeExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.stopPropagation();
                    void trackItemDownload(item.id);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E89B2D] hover:text-[#F2AE4B] transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {cat.storageType === 'external_image' ? t.viewFullImage : t.openDownload}
                </a>
              ) : (
                <span className="text-xs font-medium text-[#E89B2D] whitespace-nowrap shrink-0">
                  {t.details}
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
});
