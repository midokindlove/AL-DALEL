import type { PortalSection, SectionFieldKey, SectionTemplateId, StorageType } from '../types/portal';

export interface SectionTemplatePreset {
  id: SectionTemplateId;
  labelAr: string;
  labelEn: string;
  hintAr: string;
  hintEn: string;
  storageType: StorageType;
  storageLabelAr: string;
  storageLabelEn: string;
  fields: SectionFieldKey[];
  searchBoost: number;
}

export const ALL_SECTION_FIELDS: SectionFieldKey[] = [
  'title',
  'command',
  'shortcuts',
  'code',
  'itemId',
  'imageUrl',
  'downloadUrl',
  'description',
  'tags',
];

export const SECTION_FIELD_META: Record<
  SectionFieldKey,
  { labelAr: string; labelEn: string }
> = {
  title: {
    labelAr: 'العنوان (Title)',
    labelEn: 'Title',
  },
  command: {
    labelAr: 'الأمر (مثل ints)',
    labelEn: 'Command',
  },
  shortcuts: {
    labelAr: 'مفاتيح الاختصار للبحث',
    labelEn: 'Search Shortcuts',
  },
  code: {
    labelAr: 'كود اختياري (XML / Lua)',
    labelEn: 'Optional Code Snippet',
  },
  itemId: {
    labelAr: 'رقم الأيدي (ID)',
    labelEn: 'ID Number',
  },
  imageUrl: {
    labelAr: 'رابط الصورة (URL)',
    labelEn: 'Image URL',
  },
  downloadUrl: {
    labelAr: 'رابط تحميل الملفات',
    labelEn: 'Files Download URL',
  },
  description: {
    labelAr: 'الوصف / الشرح',
    labelEn: 'Description / Text',
  },
  tags: {
    labelAr: 'كلمات البحث (Tags)',
    labelEn: 'Search Tags',
  },
};

export const SECTION_TEMPLATE_PRESETS: SectionTemplatePreset[] = [
  {
    id: 'commands',
    labelAr: 'أوامر نصية',
    labelEn: 'Commands',
    hintAr: 'أمر + مفاتيح اختصار + شرح + كود اختياري',
    hintEn: 'Command + shortcuts + note + optional code',
    storageType: 'text',
    storageLabelAr: 'نصوص داخل الموقع',
    storageLabelEn: 'Stored as text',
    fields: ['command', 'shortcuts', 'description', 'code', 'tags'],
    searchBoost: 25,
  },
  {
    id: 'image_id',
    labelAr: 'صور وانتروهات',
    labelEn: 'Images & Intros',
    hintAr: 'صورة + رقم ID يظهر للمستخدمين',
    hintEn: 'Image + visible ID number',
    storageType: 'external_image',
    storageLabelAr: 'روابط صور خارجية',
    storageLabelEn: 'External image links',
    fields: ['imageUrl', 'itemId'],
    searchBoost: 18,
  },
  {
    id: 'skin_image_id',
    labelAr: 'اسكنات (تحميل الصورة)',
    labelEn: 'Skins (Image Download)',
    hintAr: 'صورة + رقم ID + زر تنزيل الصورة',
    hintEn: 'Image + ID + download image button',
    storageType: 'external_image',
    storageLabelAr: 'صورة قابلة للتحميل',
    storageLabelEn: 'Downloadable image',
    fields: ['imageUrl', 'itemId'],
    searchBoost: 0,
  },
  {
    id: 'file_download',
    labelAr: 'مودات وأبجكتات ومابات',
    labelEn: 'Mods, Objects & Maps',
    hintAr: 'عنوان + صورة + تحميل الملفات + وصف',
    hintEn: 'Title + image + file download + description',
    storageType: 'external_link',
    storageLabelAr: 'روابط تحميل خارجية',
    storageLabelEn: 'External download links',
    fields: ['title', 'imageUrl', 'downloadUrl', 'description', 'tags'],
    searchBoost: 0,
  },
  {
    id: 'file_download_id',
    labelAr: 'ملفات مع رقم ID',
    labelEn: 'Files with ID',
    hintAr: 'عنوان + صورة + تحميل + وصف + رقم ID',
    hintEn: 'Title + image + download + note + ID',
    storageType: 'external_link',
    storageLabelAr: 'روابط تحميل خارجية',
    storageLabelEn: 'External download links',
    fields: ['title', 'imageUrl', 'downloadUrl', 'description', 'itemId', 'tags'],
    searchBoost: 0,
  },
  {
    id: 'custom',
    labelAr: 'مخصص',
    labelEn: 'Custom',
    hintAr: 'اختر الحقول المطلوبة يدوياً',
    hintEn: 'Pick fields manually',
    storageType: 'external_link',
    storageLabelAr: 'روابط خارجية',
    storageLabelEn: 'External links',
    fields: ['title', 'imageUrl', 'downloadUrl', 'description', 'tags'],
    searchBoost: 0,
  },
];

export function resolveSectionFormFields(section?: PortalSection | null): SectionFieldKey[] {
  if (section?.formFields && section.formFields.length > 0) {
    return section.formFields;
  }
  if (!section) return ['command', 'shortcuts', 'description', 'code', 'tags'];
  if (section.itemTemplate && section.itemTemplate !== 'custom') {
    const preset = SECTION_TEMPLATE_PRESETS.find((p) => p.id === section.itemTemplate);
    if (preset) return preset.fields;
  }
  if (section.storageType === 'text' || section.id === 'commands') {
    return ['command', 'shortcuts', 'description', 'code', 'tags'];
  }
  if (section.id === 'skins') {
    return ['imageUrl', 'itemId'];
  }
  if (section.storageType === 'external_image' || section.id === 'images') {
    return ['imageUrl', 'itemId'];
  }
  return ['title', 'imageUrl', 'downloadUrl', 'description', 'tags'];
}

export function getTemplatePreset(id?: SectionTemplateId): SectionTemplatePreset {
  return (
    SECTION_TEMPLATE_PRESETS.find((p) => p.id === id) ||
    SECTION_TEMPLATE_PRESETS.find((p) => p.id === 'file_download') ||
    SECTION_TEMPLATE_PRESETS[0]
  );
}
