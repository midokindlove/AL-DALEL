import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Hash,
  Image as ImageIcon,
  Layers,
  Link2,
  Map as MapIcon,
  Package,
  Plus,
  SlidersHorizontal,
  Tag,
  Terminal,
  User,
  X,
  Zap,
} from 'lucide-react';
import { getText, SUBTYPE_LIST, SUBTYPE_LABELS, UI_COPY } from '../data/i18n';
import { getTemplatePreset, resolveSectionFormFields } from '../lib/sectionTemplates';
import { isValidSafeUrl } from '../lib/validation';
import type {
  CategoryId,
  Language,
  PortalSection,
  SubTypeId,
} from '../types/portal';
import { ResilientImage } from './ResilientImage';

export interface ItemFormState {
  existingId?: string;
  category: CategoryId;
  subType: SubTypeId;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  contentText: string;
  commandSyntax: string;
  shortcutsInput: string;
  codeSnippet: string;
  itemCodeId: string;
  externalUrl: string;
  sourcePageUrl: string;
  previewImageUrl: string;
  tagsInput: string;
  searchPriority: number;
  isPublished: boolean;
}

interface ItemEditorModalProps {
  lang: Language;
  sections: PortalSection[];
  itemForm: ItemFormState;
  setItemForm: React.Dispatch<React.SetStateAction<ItemFormState | null>>;
  busy: boolean;
  onClose: () => void;
  onSave: (options: {
    keepOpen: boolean;
    overrideTagsInput?: string;
    overrideShortcutsInput?: string;
  }) => Promise<void>;
}

export function getSectionIcon(sec: PortalSection) {
  const id = sec.id.toLowerCase();
  if (id === 'commands' || sec.itemTemplate === 'commands') return Terminal;
  if (id === 'vehicles' || id === 'cars') return Car;
  if (id === 'images' || id === 'intros' || sec.itemTemplate === 'image_id') return ImageIcon;
  if (id === 'mods') return Package;
  if (id === 'objects') return Box;
  if (id === 'skins') return User;
  if (id === 'maps') return MapIcon;
  if (sec.itemTemplate === 'file_download_id') return Box;
  if (sec.itemTemplate === 'file_download') return Package;
  return Layers;
}

export function defaultSubTypeForSection(sec?: PortalSection): SubTypeId {
  if (!sec) return 'general';
  if (sec.id === 'commands' || sec.itemTemplate === 'commands') return 'server';
  if (sec.id === 'vehicles' || sec.id === 'cars') return 'vehicle';
  if (sec.id === 'images' || sec.itemTemplate === 'image_id') return 'intro';
  if (sec.id === 'skins') return 'skin';
  if (sec.id === 'maps') return 'map';
  if (sec.id === 'objects') return 'building';
  return 'general';
}

function parseTags(raw: string): string[] {
  return raw
    .split(/[,،]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function ItemEditorModal({
  lang,
  sections,
  itemForm,
  setItemForm,
  busy,
  onClose,
  onSave,
}: ItemEditorModalProps) {
  const t = UI_COPY[lang];
  const isUiAr = lang === 'ar';
  const titleInputRef = useRef<HTMLInputElement>(null);
  const commandInputRef = useRef<HTMLInputElement>(null);

  // In-place language switcher: swaps the SAME inputs between Arabic & English
  const [editLang, setEditLang] = useState<Language>(lang);
  const isEditAr = editLang === 'ar';

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showMobilePreview, setShowMobilePreview] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [shortcutDraft, setShortcutDraft] = useState('');
  const [inlineError, setInlineError] = useState<string | null>(null);

  const activeSection = useMemo(
    () => sections.find((s) => s.id === itemForm.category) || sections[0],
    [sections, itemForm.category],
  );
  const activePreset = getTemplatePreset(activeSection?.itemTemplate);
  const activeFields = resolveSectionFormFields(activeSection);

  const showTitle = activeFields.includes('title');
  const showCmd = activeFields.includes('command');
  const showShortcuts = activeFields.includes('shortcuts');
  const showCode = activeFields.includes('code');
  const showId = activeFields.includes('itemId');
  const showImg = activeFields.includes('imageUrl');
  const showDownload = activeFields.includes('downloadUrl');
  const showDesc = activeFields.includes('description');
  const showTags = activeFields.includes('tags');
  const isSkinTemplate =
    activeSection?.itemTemplate === 'skin_image_id' || activeSection?.id === 'skins';
  const hasTextFields = showTitle || showDesc;

  const trimmedImg = itemForm.previewImageUrl.trim();
  const hasImgValue = trimmedImg.length > 0;
  const imgValid = hasImgValue && isValidSafeUrl(trimmedImg);

  const trimmedDownload = itemForm.externalUrl.trim();
  const hasDownloadValue = trimmedDownload.length > 0;
  const downloadValid = hasDownloadValue && isValidSafeUrl(trimmedDownload);

  const trimmedSourcePage = itemForm.sourcePageUrl.trim();
  const hasSourcePageValue = trimmedSourcePage.length > 0;
  const sourcePageValid = hasSourcePageValue && isValidSafeUrl(trimmedSourcePage);

  const tags = useMemo(() => parseTags(itemForm.tagsInput), [itemForm.tagsInput]);
  const shortcuts = useMemo(
    () => parseTags(itemForm.shortcutsInput),
    [itemForm.shortcutsInput],
  );

  const hasArContent = Boolean(itemForm.titleAr.trim() || itemForm.summaryAr.trim());
  const hasEnContent = Boolean(itemForm.titleEn.trim() || itemForm.summaryEn.trim());

  const activeTitle = isEditAr ? itemForm.titleAr : itemForm.titleEn;
  const activeSummary = isEditAr ? itemForm.summaryAr : itemForm.summaryEn;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  useEffect(() => {
    if (!itemForm.existingId) {
      if (showTitle) titleInputRef.current?.focus();
      else if (showCmd) commandInputRef.current?.focus();
    }
  }, [itemForm.existingId, itemForm.category, showTitle, showCmd]);

  const updateField = <K extends keyof ItemFormState>(key: K, value: ItemFormState[K]) => {
    setInlineError(null);
    setItemForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const addTag = (raw: string) => {
    const cleaned = raw.replace(/[,،]+/g, '').trim();
    if (!cleaned) return;
    if (tags.some((existing) => existing.toLowerCase() === cleaned.toLowerCase())) {
      setTagDraft('');
      return;
    }
    updateField('tagsInput', [...tags, cleaned].join(', '));
    setTagDraft('');
  };

  const removeTag = (index: number) => {
    updateField(
      'tagsInput',
      tags.filter((_, i) => i !== index).join(', '),
    );
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
      e.preventDefault();
      addTag(tagDraft);
    } else if (e.key === 'Backspace' && !tagDraft && tags.length > 0) {
      removeTag(tags.length - 1);
    }
  };

  const addShortcut = (raw: string) => {
    const cleaned = raw.replace(/[,،]+/g, '').trim();
    if (!cleaned) return;
    if (shortcuts.some((existing) => existing.toLowerCase() === cleaned.toLowerCase())) {
      setShortcutDraft('');
      return;
    }
    updateField('shortcutsInput', [...shortcuts, cleaned].join(', '));
    setShortcutDraft('');
  };

  const removeShortcut = (index: number) => {
    updateField(
      'shortcutsInput',
      shortcuts.filter((_, i) => i !== index).join(', '),
    );
  };

  const handleShortcutKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
      e.preventDefault();
      addShortcut(shortcutDraft);
    } else if (e.key === 'Backspace' && !shortcutDraft && shortcuts.length > 0) {
      removeShortcut(shortcuts.length - 1);
    }
  };

  const validateAndSubmit = async (keepOpen: boolean) => {
    const anyTitle = itemForm.titleAr.trim() || itemForm.titleEn.trim();
    if (showTitle && !anyTitle) {
      setInlineError(
        isUiAr ? 'يرجى كتابة عنوان العنصر أولاً.' : 'Please enter a title first.',
      );
      titleInputRef.current?.focus();
      return;
    }
    if (
      !showTitle &&
      !itemForm.commandSyntax.trim() &&
      !itemForm.codeSnippet.trim() &&
      !itemForm.summaryAr.trim() &&
      !itemForm.summaryEn.trim() &&
      !itemForm.itemCodeId.trim() &&
      !trimmedImg &&
      !trimmedDownload
    ) {
      setInlineError(
        isUiAr
          ? 'يرجى تعبئة الأمر أو الشرح أو الكود قبل الحفظ.'
          : 'Please fill in the command, description, or code before saving.',
      );
      commandInputRef.current?.focus();
      return;
    }
    if (showImg && hasImgValue && !imgValid) {
      setInlineError(
        isUiAr
          ? 'رابط الصورة غير صالح — تأكد أنه يبدأ بـ https:// أو http://'
          : 'Image URL must start with https:// or http://',
      );
      return;
    }
    if (showDownload && hasDownloadValue && !downloadValid) {
      setInlineError(
        isUiAr
          ? 'رابط التحميل غير صالح — تأكد أنه يبدأ بـ https:// أو http://'
          : 'Download URL must start with https:// or http://',
      );
      return;
    }

    let overrideTagsInput: string | undefined;
    if (tagDraft.trim()) {
      const merged = [...tags, tagDraft.trim()];
      const unique = merged.filter(
        (v, i, arr) => arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i,
      );
      overrideTagsInput = unique.join(', ');
      setItemForm((prev) => (prev ? { ...prev, tagsInput: overrideTagsInput! } : prev));
      setTagDraft('');
    }

    let overrideShortcutsInput: string | undefined;
    if (shortcutDraft.trim()) {
      const mergedSc = [...shortcuts, shortcutDraft.trim()];
      const uniqueSc = mergedSc.filter(
        (v, i, arr) => arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i,
      );
      overrideShortcutsInput = uniqueSc.join(', ');
      setItemForm((prev) =>
        prev ? { ...prev, shortcutsInput: overrideShortcutsInput! } : prev,
      );
      setShortcutDraft('');
    }

    await onSave({ keepOpen, overrideTagsInput, overrideShortcutsInput });
    if (keepOpen) {
      setTagDraft('');
      setShortcutDraft('');
      setEditLang(lang);
      window.setTimeout(() => {
        if (showTitle) titleInputRef.current?.focus();
        else if (showCmd) commandInputRef.current?.focus();
      }, 60);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void validateAndSubmit(false);
  };

  // Preview follows the currently active edit language (with fallback to other language)
  const previewTitle =
    (isEditAr
      ? itemForm.titleAr.trim() || itemForm.titleEn.trim()
      : itemForm.titleEn.trim() || itemForm.titleAr.trim()) ||
    (isEditAr ? 'عنوان العنصر سيظهر هنا' : 'Item title will appear here');

  const previewSummary =
    (isEditAr
      ? itemForm.summaryAr.trim() || itemForm.summaryEn.trim()
      : itemForm.summaryEn.trim() || itemForm.summaryAr.trim()) ||
    itemForm.contentText.trim() ||
    (isEditAr
      ? 'وصف مختصر يوضح فائدة هذا العنصر للاعبين...'
      : 'Short description shown to players...');

  const previewCopyable = itemForm.commandSyntax.trim() || itemForm.codeSnippet.trim();
  const hasRealTitle = Boolean(itemForm.titleAr.trim() || itemForm.titleEn.trim());
  const hasRealSummary = Boolean(
    itemForm.summaryAr.trim() || itemForm.summaryEn.trim() || itemForm.contentText.trim(),
  );

  const quickTagSuggestions = useMemo(() => {
    const base = showCmd
      ? isEditAr
        ? ['أمر', 'سيرفر', 'MTA', 'اختصار']
        : ['command', 'server', 'MTA', 'shortcut']
      : showImg && !showDownload
        ? isEditAr
          ? ['انترو', 'خلفية', 'دخول', 'ID']
          : ['intro', 'wallpaper', 'login', 'ID']
        : isEditAr
          ? ['مود', 'تحميل', 'MTA', 'HD']
          : ['mod', 'download', 'MTA', 'HD'];
    return base.filter(
      (sug) => !tags.some((existing) => existing.toLowerCase() === sug.toLowerCase()),
    );
  }, [showCmd, showImg, showDownload, isEditAr, tags]);

  const checklist = useMemo(() => {
    const rows: { ok: boolean; label: string }[] = [];
    if (showTitle) {
      rows.push({ ok: hasRealTitle, label: isUiAr ? 'العنوان' : 'Title' });
    }
    if (showCmd) {
      rows.push({
        ok: Boolean(itemForm.commandSyntax.trim() || itemForm.codeSnippet.trim()),
        label: isUiAr ? 'الأمر أو الكود' : 'Command / Code',
      });
    }
    if (showId) {
      rows.push({
        ok: Boolean(itemForm.itemCodeId.trim()),
        label: isUiAr ? 'المعرّف' : 'ID',
      });
    }
    if (showImg) {
      rows.push({ ok: imgValid, label: isUiAr ? 'رابط الصورة' : 'Image URL' });
    }
    if (showDownload) {
      rows.push({ ok: downloadValid, label: isUiAr ? 'رابط التحميل' : 'Download URL' });
    }
    if (showDesc) {
      rows.push({ ok: hasRealSummary, label: isUiAr ? 'الوصف / الشرح' : 'Description' });
    }
    return rows;
  }, [
    hasRealTitle,
    hasRealSummary,
    showTitle,
    showCmd,
    showId,
    showImg,
    showDownload,
    showDesc,
    itemForm.commandSyntax,
    itemForm.codeSnippet,
    itemForm.itemCodeId,
    imgValid,
    downloadValid,
    isUiAr,
  ]);

  const completedCount = checklist.filter((c) => c.ok).length;
  const pct = Math.round((completedCount / Math.max(checklist.length, 1)) * 100);
  const ActiveIcon = activeSection ? getSectionIcon(activeSection) : Layers;

  const renderPreviewCard = () => (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F4F1EA]">
          <Eye className="w-3.5 h-3.5 text-[#E89B2D]" />
          {isUiAr ? 'معاينة البطاقة' : 'Card Preview'}
        </span>
        <span className="text-[11px] font-mono text-[#A19E95] uppercase">
          {editLang}
        </span>
      </div>

      <div
        dir={isEditAr ? 'rtl' : 'ltr'}
        className="rounded-xl border border-[#272930] bg-[#141518] overflow-hidden shadow-lg"
      >
        {imgValid ? (
          <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0B0C0E] border-b border-[#272930]">
            <ResilientImage
              src={trimmedImg}
              alt={previewTitle}
              className="w-full h-full object-cover"
              fallbackLabel={previewTitle}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
            {showId && itemForm.itemCodeId.trim() && (
              <span
                dir="ltr"
                className="absolute bottom-2.5 start-2.5 px-2 py-0.5 rounded bg-black/80 border border-[#E89B2D]/40 font-mono text-[11px] text-[#E89B2D] tabular-nums"
              >
                #{itemForm.itemCodeId.trim()}
              </span>
            )}
          </div>
        ) : showImg ? (
          <div className="aspect-[16/10] w-full bg-[#0B0C0E] border-b border-[#272930] flex flex-col items-center justify-center gap-2 text-[#A19E95]/65 px-4 text-center">
            <ImageIcon className="w-7 h-7" />
            <span className="text-[11px]">
              {hasImgValue && !imgValid
                ? isEditAr
                  ? 'الرابط غير صالح'
                  : 'Invalid image URL'
                : isEditAr
                  ? 'ستظهر الصورة هنا تلقائياً'
                  : 'Image preview appears here'}
            </span>
          </div>
        ) : (
          <div
            dir="ltr"
            className="px-4 py-3.5 bg-[#0B0C0E] border-b border-[#272930] font-mono text-xs overflow-hidden"
          >
            <p className="line-clamp-3 whitespace-pre-wrap leading-relaxed text-[#E89B2D]/95">
              {previewCopyable ||
                getText(editLang, activePreset.storageLabelAr, activePreset.storageLabelEn)}
            </p>
          </div>
        )}

        <div className="p-4 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#A19E95]">
            <span className="text-[#E89B2D] font-medium">
              {activeSection
                ? getText(
                    editLang,
                    activeSection.shortAr || activeSection.labelAr,
                    activeSection.shortEn || activeSection.labelEn,
                  )
                : ''}
            </span>
            {itemForm.itemCodeId.trim() && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#F4F1EA] tabular-nums" dir="ltr">
                  #{itemForm.itemCodeId.trim()}
                </span>
              </>
            )}
            {(() => {
              const secLabel = activeSection
                ? getText(
                    editLang,
                    activeSection.shortAr || activeSection.labelAr,
                    activeSection.shortEn || activeSection.labelEn,
                  )
                    .trim()
                    .toLowerCase()
                : '';
              const subLabel = (SUBTYPE_LABELS[itemForm.subType]?.[editLang] || itemForm.subType).trim();
              if (!subLabel || itemForm.subType === 'general' || subLabel.toLowerCase() === secLabel) {
                return null;
              }
              return (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{subLabel}</span>
                </>
              );
            })()}
          </div>

          {showTitle && (
            <h4
              className={`text-sm font-bold leading-snug line-clamp-2 ${
                hasRealTitle ? 'text-[#F4F1EA]' : 'text-[#A19E95]/55'
              }`}
            >
              {previewTitle}
            </h4>
          )}

          {showDesc && (
            <p
              className={`leading-relaxed line-clamp-2 ${
                showTitle
                  ? `text-xs ${hasRealSummary ? 'text-[#A19E95]' : 'text-[#A19E95]/40'}`
                  : `text-sm font-medium ${hasRealSummary ? 'text-[#F4F1EA]' : 'text-[#A19E95]/50'}`
              }`}
            >
              {previewSummary}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#272930] text-[11px]">
            <span className={itemForm.isPublished ? 'text-[#3B8A57]' : 'text-[#A19E95]'}>
              {itemForm.isPublished ? UI_COPY[editLang].published : UI_COPY[editLang].draft}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[#E89B2D]">
              {isSkinTemplate ? (
                <>
                  <Download className="w-3 h-3" />
                  {isEditAr ? 'تحميل السكن' : 'Download'}
                </>
              ) : previewCopyable ? (
                <>
                  <Copy className="w-3 h-3" />
                  {itemForm.commandSyntax.trim()
                    ? UI_COPY[editLang].copyCommand
                    : isEditAr
                      ? 'نسخ الكود'
                      : 'Copy Code'}
                </>
              ) : downloadValid ? (
                <>
                  <ExternalLink className="w-3 h-3" />
                  {UI_COPY[editLang].openDownload}
                </>
              ) : showId && !showTitle && !showDesc ? (
                <>
                  <Copy className="w-3 h-3" />
                  {isEditAr ? 'نسخ' : 'Copy'}
                </>
              ) : (
                UI_COPY[editLang].details
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Compact Completion Meter */}
      <div className="rounded-xl border border-[#272930] bg-[#141518] p-3 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-[#F4F1EA]">
            {isUiAr ? 'جاهزية العنصر' : 'Completeness'}
          </span>
          <span className="text-[#E89B2D] font-mono tabular-nums">{pct}%</span>
        </div>
        <div className="h-1.5 rounded-full bg-[#0B0C0E] overflow-hidden">
          <div
            className="h-full bg-[#E89B2D] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {checklist.map((row) => (
            <span
              key={row.label}
              className={`inline-flex items-center gap-1 text-[11px] ${
                row.ok ? 'text-[#F4F1EA]' : 'text-[#A19E95]/65'
              }`}
            >
              {row.ok ? (
                <CheckCircle2 className="w-3 h-3 text-[#3B8A57] shrink-0" />
              ) : (
                <span className="w-3 h-3 rounded-full border border-[#272930] shrink-0" />
              )}
              {row.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2.5 sm:p-5 safe-pb-modal"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={handleFormSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-2xl border border-[#272930] bg-[#141518] shadow-2xl overflow-hidden"
      >
        {/* Header: Section badge + In-place Language Switcher */}
        <div className="px-5 py-3.5 border-b border-[#272930] bg-[#141518] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E89B2D]/15 border border-[#E89B2D]/30 flex items-center justify-center shrink-0">
              <ActiveIcon className="w-4.5 h-4.5 text-[#E89B2D]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[#F4F1EA] truncate">
                {itemForm.existingId
                  ? isUiAr
                    ? `تعديل في قسم ${activeSection?.shortAr || activeSection?.labelAr || ''}`
                    : `Edit in ${activeSection?.shortEn || activeSection?.labelEn || ''}`
                  : isUiAr
                    ? `إضافة في قسم ${activeSection?.shortAr || activeSection?.labelAr || ''}`
                    : `New in ${activeSection?.shortEn || activeSection?.labelEn || ''}`}
              </h3>
              <p className="text-[11px] text-[#A19E95] truncate">
                {getText(lang, activePreset.hintAr, activePreset.hintEn)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* In-Place AR / EN Toggle Switcher (only shown when section has text fields) */}
            {hasTextFields && (
              <div
                role="tablist"
                aria-label={isUiAr ? 'لغة الحقول' : 'Field language'}
                className="inline-flex items-center p-0.5 rounded-xl bg-[#0B0C0E] border border-[#272930]"
              >
                <Globe className="w-3.5 h-3.5 text-[#A19E95] mx-1.5 hidden sm:block" />
                <button
                  type="button"
                  role="tab"
                  aria-selected={editLang === 'ar'}
                  onClick={() => setEditLang('ar')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    editLang === 'ar'
                      ? 'bg-[#E89B2D] text-[#0B0C0E]'
                      : 'text-[#A19E95] hover:text-[#F4F1EA]'
                  }`}
                >
                  <span>عربي</span>
                  {hasArContent && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        editLang === 'ar' ? 'bg-[#0B0C0E]/70' : 'bg-[#3B8A57]'
                      }`}
                    />
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editLang === 'en'}
                  onClick={() => setEditLang('en')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    editLang === 'en'
                      ? 'bg-[#E89B2D] text-[#0B0C0E]'
                      : 'text-[#A19E95] hover:text-[#F4F1EA]'
                  }`}
                >
                  <span>EN</span>
                  {hasEnContent && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        editLang === 'en' ? 'bg-[#0B0C0E]/70' : 'bg-[#3B8A57]'
                      }`}
                    />
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowMobilePreview((v) => !v)}
              aria-label={isUiAr ? 'معاينة' : 'Preview'}
              className={`lg:hidden p-2 rounded-lg border text-xs transition-colors ${
                showMobilePreview
                  ? 'border-[#E89B2D] bg-[#E89B2D]/15 text-[#E89B2D]'
                  : 'border-[#272930] text-[#A19E95] hover:text-[#F4F1EA]'
              }`}
            >
              <Eye className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label={t.cancel}
              className="p-2 rounded-lg text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21] transition-colors"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scroll-thin">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_296px]">
            {/* Form Column */}
            <div className="p-5 space-y-4">
              {inlineError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#DC4C46]/50 bg-[#DC4C46]/10 text-xs text-[#F4F1EA]"
                >
                  <AlertCircle className="w-4 h-4 text-[#DC4C46] shrink-0" />
                  <span>{inlineError}</span>
                </div>
              )}

              {showMobilePreview && (
                <div className="lg:hidden rounded-xl border border-[#272930] bg-[#0B0C0E]/60 p-3.5">
                  {renderPreviewCard()}
                </div>
              )}

              {hasTextFields && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#A19E95]">
                  <span>
                    {isEditAr
                      ? 'تعديل النصوص العربية — بدّل إلى EN من الأعلى لإضافة ترجمة إنجليزية في نفس المربعات.'
                      : 'Editing English text — any empty language mirrors the filled one automatically on save.'}
                  </span>
                </div>
              )}
              {isSkinTemplate && (
                <div className="px-3.5 py-2.5 rounded-xl border border-[#E89B2D]/30 bg-[#E89B2D]/10 text-xs text-[#F4F1EA]">
                  {isUiAr
                    ? 'زر تنزيل السكن سيقوم تلقائياً بتنزيل الصورة نفسها للمستخدم عند الضغط عليه.'
                    : 'The Download Skin button will automatically download this image directly for visitors.'}
                </div>
              )}

              {/* Title + ID (hidden cleanly when section disables 'title') */}
              {(showTitle || showId) && (
                <div
                  className={
                    showTitle && showId ? 'grid sm:grid-cols-[minmax(0,1fr)_140px] gap-3' : ''
                  }
                >
                  {showTitle && (
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#A19E95]">
                        {isEditAr ? 'العنوان (عربي)' : 'Title (English)'}{' '}
                        <span className="text-[#E89B2D]">*</span>
                      </span>
                      <input
                        ref={titleInputRef}
                        dir={isEditAr ? 'rtl' : 'ltr'}
                        placeholder={
                          showImg && !showDownload
                            ? isEditAr
                              ? 'مثال: انترو شاشة الدخول'
                              : 'e.g. Login Intro Backdrop'
                            : isEditAr
                              ? 'اكتب اسم العنصر...'
                              : 'Enter item title...'
                        }
                        value={activeTitle}
                        onChange={(e) =>
                          updateField(isEditAr ? 'titleAr' : 'titleEn', e.target.value)
                        }
                        className="w-full rounded-xl bg-[#0B0C0E] border border-[#272930] focus:border-[#E89B2D] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F1EA] placeholder:text-[#A19E95]/45 transition-colors"
                      />
                    </label>
                  )}

                  {showId && (
                    <label className="block space-y-1">
                      <span className="flex items-center gap-1 text-xs font-medium text-[#A19E95]">
                        <Hash className="w-3.5 h-3.5 text-[#E89B2D]" />
                        {isEditAr ? 'رقم ID' : 'ID Number'}
                      </span>
                      <input
                        dir="ltr"
                        placeholder="980"
                        value={itemForm.itemCodeId}
                        onChange={(e) => updateField('itemCodeId', e.target.value)}
                        className="w-full rounded-xl bg-[#0B0C0E] border border-[#272930] focus:border-[#E89B2D] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-[#E89B2D] tabular-nums placeholder:text-[#A19E95]/40 transition-colors"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Command Shortcut */}
              {showCmd && (
                <div className="space-y-1">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-[#A19E95]">
                    <Terminal className="w-3.5 h-3.5 text-[#E89B2D]" />
                    {isEditAr ? 'الأمر / الاختصار' : 'Command / Shortcut'}
                  </label>
                  <div className="flex items-center rounded-xl bg-[#0B0C0E] border border-[#272930] focus-within:border-[#E89B2D] transition-colors overflow-hidden">
                    <span
                      dir="ltr"
                      className="px-3 py-2.5 bg-[#1B1D21] border-e border-[#272930] font-mono text-xs text-[#E89B2D] select-none shrink-0"
                    >
                      /
                    </span>
                    <input
                      ref={commandInputRef}
                      dir="ltr"
                      placeholder="ints  or  /interiors"
                      value={itemForm.commandSyntax}
                      onChange={(e) => updateField('commandSyntax', e.target.value)}
                      className="w-full bg-transparent px-3 py-2.5 text-sm font-mono text-[#E89B2D] placeholder:text-[#A19E95]/40 focus:outline-none"
                    />
                    {itemForm.commandSyntax && (
                      <button
                        type="button"
                        onClick={() => updateField('commandSyntax', '')}
                        className="p-2.5 text-[#A19E95] hover:text-[#F4F1EA]"
                        aria-label="Clear command"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Search Shortcuts (groups multiple commands under shared shortcut key) */}
              {showShortcuts && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-[#F4F1EA]">
                      <Zap className="w-3.5 h-3.5 text-[#E89B2D]" />
                      {isEditAr
                        ? 'الاختصار (مفاتيح البحث)'
                        : 'Shortcuts (Search Keys)'}
                    </label>
                    <span className="text-[11px] text-[#A19E95]">
                      {isEditAr
                        ? 'اضغط Enter لإضافة اختصار'
                        : 'Press Enter to add'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#0B0C0E] border border-[#272930] focus-within:border-[#E89B2D] px-2.5 py-2 transition-colors">
                    {shortcuts.map((sc, idx) => (
                      <span
                        key={`${sc}-${idx}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E89B2D]/15 border border-[#E89B2D]/40 text-xs font-semibold text-[#F2AE4B]"
                      >
                        <Zap className="w-3 h-3" />
                        <span>{sc}</span>
                        <button
                          type="button"
                          onClick={() => removeShortcut(idx)}
                          aria-label={`Remove ${sc}`}
                          className="hover:text-white transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={shortcutDraft}
                      onChange={(e) => setShortcutDraft(e.target.value)}
                      onKeyDown={handleShortcutKeyDown}
                      onBlur={() => {
                        if (shortcutDraft.trim()) addShortcut(shortcutDraft);
                      }}
                      placeholder={
                        shortcuts.length === 0
                          ? isEditAr
                            ? 'مثال: بيوت، car، gate'
                            : 'e.g. car, house, gate'
                          : isEditAr
                            ? 'أضف اختصاراً آخر...'
                            : 'Add another...'
                      }
                      className="flex-1 min-w-[140px] bg-transparent px-1.5 py-1 text-sm text-[#F4F1EA] placeholder:text-[#A19E95]/50 focus:outline-none"
                    />
                  </div>
                  <p className="text-[11px] text-[#A19E95] leading-relaxed">
                    {isEditAr
                      ? 'كل الأوامر التي تحتوي على نفس الاختصار ستظهر معاً في أعلى نتائج البحث عند كتابته.'
                      : 'All commands sharing the same shortcut appear together at the top when searched.'}
                  </p>
                </div>
              )}

              {/* Image URL */}
              {showImg && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-[#A19E95]">
                      <ImageIcon className="w-3.5 h-3.5 text-[#E89B2D]" />
                      {isEditAr ? 'رابط الصورة (URL)' : 'Image URL'}
                    </label>
                    {hasImgValue && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] ${
                          imgValid ? 'text-[#3B8A57]' : 'text-[#DC4C46]'
                        }`}
                      >
                        {imgValid ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            {isEditAr ? 'رابط صحيح' : 'Valid URL'}
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3 h-3" />
                            {isEditAr ? 'يبدأ بـ https://' : 'Use https://'}
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center rounded-xl bg-[#0B0C0E] border border-[#272930] focus-within:border-[#E89B2D] transition-colors overflow-hidden">
                    <input
                      dir="ltr"
                      placeholder="https://i.imgur.com/... أو رابط Discord CDN"
                      value={itemForm.previewImageUrl}
                      onChange={(e) => updateField('previewImageUrl', e.target.value)}
                      className="w-full bg-transparent px-3.5 py-2.5 text-sm font-mono text-[#F4F1EA] placeholder:text-[#A19E95]/45 focus:outline-none"
                    />
                    {hasImgValue && (
                      <button
                        type="button"
                        onClick={() => updateField('previewImageUrl', '')}
                        className="p-2.5 text-[#A19E95] hover:text-[#F4F1EA]"
                        aria-label="Clear image URL"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Download URL */}
              {showDownload && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-[#A19E95]">
                      <Download className="w-3.5 h-3.5 text-[#E89B2D]" />
                      {isEditAr ? 'رابط التحميل الخارجي' : 'Download URL'}
                    </label>
                    {hasDownloadValue && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] ${
                          downloadValid ? 'text-[#3B8A57]' : 'text-[#DC4C46]'
                        }`}
                      >
                        {downloadValid ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            {isEditAr ? 'رابط جاهز' : 'Valid link'}
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3 h-3" />
                            {isEditAr ? 'يبدأ بـ https://' : 'Use https://'}
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center rounded-xl bg-[#0B0C0E] border border-[#272930] focus-within:border-[#E89B2D] transition-colors overflow-hidden">
                    <span className="px-3 py-2.5 bg-[#1B1D21] border-e border-[#272930] text-[#A19E95] shrink-0">
                      <Link2 className="w-3.5 h-3.5" />
                    </span>
                    <input
                      dir="ltr"
                      placeholder="https://drive.google.com/..."
                      value={itemForm.externalUrl}
                      onChange={(e) => updateField('externalUrl', e.target.value)}
                      className="w-full bg-transparent px-3 py-2.5 text-sm font-mono text-[#F4F1EA] placeholder:text-[#A19E95]/45 focus:outline-none"
                    />
                    {downloadValid && (
                      <a
                        href={trimmedDownload}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={isEditAr ? 'تجربة فتح الرابط' : 'Test link'}
                        className="p-2.5 text-[#E89B2D] hover:bg-[#1B1D21] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {hasDownloadValue && (
                      <button
                        type="button"
                        onClick={() => updateField('externalUrl', '')}
                        className="p-2.5 text-[#A19E95] hover:text-[#F4F1EA]"
                        aria-label="Clear download URL"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Source / Map Page URL (optional alongside downloadUrl) */}
              {showDownload && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-[#A19E95]">
                      <ExternalLink className="w-3.5 h-3.5 text-[#E89B2D]" />
                      {isEditAr ? 'رابط صفحة الماب / المصدر (اختياري)' : 'Map / Source Page URL (optional)'}
                    </label>
                    {hasSourcePageValue && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] ${
                          sourcePageValid ? 'text-[#3B8A57]' : 'text-[#DC4C46]'
                        }`}
                      >
                        {sourcePageValid ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            {isEditAr ? 'رابط جاهز' : 'Valid link'}
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3 h-3" />
                            {isEditAr ? 'يبدأ بـ https://' : 'Use https://'}
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center rounded-xl bg-[#0B0C0E] border border-[#272930] focus-within:border-[#E89B2D] transition-colors overflow-hidden">
                    <span className="px-3 py-2.5 bg-[#1B1D21] border-e border-[#272930] text-[#A19E95] shrink-0">
                      <Link2 className="w-3.5 h-3.5" />
                    </span>
                    <input
                      dir="ltr"
                      placeholder="https://www.gtainside.com/..."
                      value={itemForm.sourcePageUrl}
                      onChange={(e) => updateField('sourcePageUrl', e.target.value)}
                      className="w-full bg-transparent px-3 py-2.5 text-sm font-mono text-[#F4F1EA] placeholder:text-[#A19E95]/45 focus:outline-none"
                    />
                    {sourcePageValid && (
                      <a
                        href={trimmedSourcePage}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={isEditAr ? 'تجربة فتح الرابط' : 'Test link'}
                        className="p-2.5 text-[#E89B2D] hover:bg-[#1B1D21] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {hasSourcePageValue && (
                      <button
                        type="button"
                        onClick={() => updateField('sourcePageUrl', '')}
                        className="p-2.5 text-[#A19E95] hover:text-[#F4F1EA]"
                        aria-label="Clear source page URL"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Short Description (only shown when section enables 'description') */}
              {showDesc && (
                <label className="block space-y-1">
                  <span className="flex items-center justify-between text-xs font-medium text-[#A19E95]">
                    <span>
                      {isEditAr ? 'الوصف / الشرح (عربي)' : 'Description / Text (English)'}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#A19E95]/65">
                      {activeSummary.length}
                    </span>
                  </span>
                  <textarea
                    rows={2}
                    dir={isEditAr ? 'rtl' : 'ltr'}
                    placeholder={
                      showCmd
                        ? isEditAr
                          ? 'مثال: لرؤية البيوت الموجودة داخل السيرفر'
                          : 'e.g. Lists all available interiors'
                        : isEditAr
                          ? 'وصف مختصر يظهر مع العنصر...'
                          : 'Short helpful description...'
                    }
                    value={activeSummary}
                    onChange={(e) =>
                      updateField(isEditAr ? 'summaryAr' : 'summaryEn', e.target.value)
                    }
                    className="w-full rounded-xl bg-[#0B0C0E] border border-[#272930] focus:border-[#E89B2D] focus:outline-none px-3.5 py-2 text-sm text-[#F4F1EA] placeholder:text-[#A19E95]/45 leading-relaxed resize-y transition-colors"
                  />
                </label>
              )}

              {/* Optional Code Snippet */}
              {showCode && (
                <div className="rounded-xl border border-[#272930] bg-[#0B0C0E] overflow-hidden focus-within:border-[#E89B2D] transition-colors">
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-[#1B1D21] border-b border-[#272930]">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F1EA]">
                      <Code2 className="w-3.5 h-3.5 text-[#E89B2D]" />
                      {isEditAr ? 'كود الأمر (XML / Lua)' : 'Code Snippet (XML / Lua)'}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] text-[#A19E95]">
                      <span>{isEditAr ? 'اختياري' : 'Optional'}</span>
                      {itemForm.codeSnippet && (
                        <button
                          type="button"
                          onClick={() => updateField('codeSnippet', '')}
                          className="text-[#E89B2D] hover:underline"
                        >
                          {isEditAr ? 'مسح' : 'Clear'}
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    dir="ltr"
                    placeholder='<object id="object (airportgate) (120)" model="980" posX="getpos1" posY="getpos2" posZ="getpos3"></object>'
                    value={itemForm.codeSnippet}
                    onChange={(e) => updateField('codeSnippet', e.target.value)}
                    className="w-full bg-transparent px-3.5 py-2 text-xs font-mono text-[#E89B2D] placeholder:text-[#A19E95]/35 leading-relaxed focus:outline-none resize-y"
                  />
                </div>
              )}

              {/* Interactive Tag Chips */}
              {showTags && (
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-[#A19E95]">
                    <Tag className="w-3.5 h-3.5 text-[#E89B2D]" />
                    {isEditAr ? 'كلمات البحث' : 'Search Tags'}
                  </label>
                  <div className="rounded-xl bg-[#0B0C0E] border border-[#272930] focus-within:border-[#E89B2D] px-3 py-1.5 flex flex-wrap items-center gap-1.5 min-h-[40px] transition-colors">
                    {tags.map((tg, idx) => (
                      <span
                        key={`${tg}-${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1B1D21] border border-[#272930] text-xs text-[#F4F1EA]"
                      >
                        {tg}
                        <button
                          type="button"
                          onClick={() => removeTag(idx)}
                          className="text-[#A19E95] hover:text-[#DC4C46]"
                          aria-label={`Remove ${tg}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={handleTagKeyDown}
                      onBlur={() => {
                        if (tagDraft.trim()) addTag(tagDraft);
                      }}
                      placeholder={
                        tags.length === 0
                          ? isEditAr
                            ? 'اكتب كلمة واضغط Enter...'
                            : 'Type tag and press Enter...'
                          : isEditAr
                            ? 'أضف كلمة...'
                            : 'Add tag...'
                      }
                      className="flex-1 min-w-[130px] bg-transparent text-xs text-[#F4F1EA] placeholder:text-[#A19E95]/45 focus:outline-none py-0.5"
                    />
                  </div>
                  {quickTagSuggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {quickTagSuggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => addTag(sug)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#272930] bg-[#0B0C0E]/60 hover:border-[#E89B2D]/60 text-[11px] text-[#A19E95] hover:text-[#F4F1EA] transition-colors"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Minimal Advanced Settings (NO duplicated translation inputs) */}
              <div className="rounded-xl border border-[#272930] bg-[#0B0C0E]/45 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21]/50 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#E89B2D]" />
                    {isUiAr ? 'إعدادات متقدمة (اختياري)' : 'Advanced options (optional)'}
                  </span>
                  {showAdvanced ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="p-3.5 pt-2.5 border-t border-[#272930] grid sm:grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs text-[#A19E95]">
                      <span>{isUiAr ? 'النوع الفرعي' : 'Sub-Type'}</span>
                      <select
                        value={itemForm.subType}
                        onChange={(e) => updateField('subType', e.target.value as SubTypeId)}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] focus:border-[#E89B2D] focus:outline-none px-3 py-2 text-sm text-[#F4F1EA]"
                      >
                        {SUBTYPE_LIST.map((st) => (
                          <option key={st} value={st}>
                            {SUBTYPE_LABELS[st][lang]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-[#A19E95]">
                        <span>{isUiAr ? 'أولوية البحث' : 'Search Priority'}</span>
                        <span className="font-mono text-[#E89B2D] tabular-nums">
                          {itemForm.searchPriority}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={itemForm.searchPriority}
                        onChange={(e) =>
                          updateField('searchPriority', Number(e.target.value) || 0)
                        }
                        className="w-full accent-[#E89B2D] mt-2"
                      />
                    </div>
                    <label className="space-y-1 text-xs text-[#A19E95] sm:col-span-2">
                      <span>{isUiAr ? 'ملاحظات إضافية' : 'Extended Notes'}</span>
                      <textarea
                        rows={2}
                        value={itemForm.contentText}
                        onChange={(e) => updateField('contentText', e.target.value)}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] focus:border-[#E89B2D] focus:outline-none px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>

            {/* Live Preview Column (Desktop) */}
            <aside className="hidden lg:block p-5 border-s border-[#272930] bg-[#0B0C0E]/55">
              <div className="sticky top-5">{renderPreviewCard()}</div>
            </aside>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-[#272930] bg-[#141518] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={itemForm.isPublished}
            onClick={() => updateField('isPublished', !itemForm.isPublished)}
            className="inline-flex items-center gap-2.5 text-sm text-[#F4F1EA]"
          >
            <span
              className={`relative w-10 h-5 rounded-full transition-colors ${
                itemForm.isPublished ? 'bg-[#3B8A57]' : 'bg-[#272930]'
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                  itemForm.isPublished ? 'start-[22px]' : 'start-0.5'
                }`}
              />
            </span>
            <span className="text-xs font-medium">
              {itemForm.isPublished
                ? isUiAr
                  ? 'نشر مباشر'
                  : 'Published'
                : isUiAr
                  ? 'مسودة'
                  : 'Draft'}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#272930] hover:border-[#3A3D47] text-xs font-medium text-[#F4F1EA] transition-colors"
            >
              {t.cancel}
            </button>

            {!itemForm.existingId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void validateAndSubmit(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E89B2D]/50 bg-[#E89B2D]/10 hover:bg-[#E89B2D]/20 text-[#E89B2D] text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {isUiAr ? 'حفظ وإضافة آخر' : 'Save & Add Another'}
              </button>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-bold transition-colors disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {busy
                ? isUiAr
                  ? 'جاري الحفظ...'
                  : 'Saving...'
                : itemForm.existingId
                  ? isUiAr
                    ? 'حفظ التعديلات'
                    : 'Save Changes'
                  : isUiAr
                    ? 'حفظ العنصر'
                    : 'Save Entry'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
