import { z } from 'zod';

const AppRoleSchema = z.enum(['admin', 'editor', 'moderator', 'member']);
const BlogRoleSchema = z.enum(['author', 'editor', 'admin']);
const StorageTypeSchema = z.enum(['text', 'external_link', 'external_image']);
const SectionTemplateIdSchema = z.enum([
  'commands',
  'image_id',
  'skin_image_id',
  'file_download',
  'file_download_id',
  'custom',
]);
const SectionFieldKeySchema = z.enum([
  'title',
  'command',
  'shortcuts',
  'code',
  'itemId',
  'imageUrl',
  'downloadUrl',
  'description',
  'tags',
]);
const SubTypeIdSchema = z.enum([
  'general',
  'intro',
  'client',
  'server',
  'vehicle',
  'weapon',
  'building',
  'interior',
  'skin',
  'map',
]);

export const CatalogItemInputSchema = z.object({
  category: z.string().trim().min(1).max(64),
  subType: SubTypeIdSchema.optional(),
  titleAr: z.string().max(180).optional(),
  titleEn: z.string().max(180).optional(),
  summaryAr: z.string().max(800).optional(),
  summaryEn: z.string().max(800).optional(),
  contentText: z.string().max(8000).optional(),
  commandSyntax: z.string().max(2000).optional(),
  shortcuts: z.union([z.array(z.string().max(80)).max(30), z.string().max(800)]).optional(),
  shortcutsInput: z.string().max(800).optional(),
  codeSnippet: z.string().max(12000).optional(),
  itemCodeId: z.string().max(64).optional(),
  externalUrl: z.string().max(600).optional(),
  sourcePageUrl: z.string().max(600).optional(),
  previewImageUrl: z.string().max(600).optional(),
  tags: z.union([z.array(z.string().max(60)).max(30), z.string().max(600)]).optional(),
  tagsInput: z.string().max(600).optional(),
  searchPriority: z.number().finite().min(0).max(500).optional(),
  isPublished: z.boolean().optional(),
}).passthrough();

export const CustomPageInputSchema = z.object({
  slug: z.string().trim().max(100).optional(),
  titleAr: z.string().max(180).optional(),
  titleEn: z.string().max(180).optional(),
  bodyAr: z.string().max(25000).optional(),
  bodyEn: z.string().max(25000).optional(),
  coverImageUrl: z.string().max(600).optional(),
  isPublished: z.boolean().optional(),
  showInNav: z.boolean().optional(),
}).passthrough();

export const SectionInputSchema = z.object({
  id: z.string().max(64).optional(),
  labelAr: z.string().trim().min(1).max(80).optional(),
  labelEn: z.string().trim().min(1).max(80).optional(),
  shortAr: z.string().max(40).optional(),
  shortEn: z.string().max(40).optional(),
  descAr: z.string().max(400).optional(),
  descEn: z.string().max(400).optional(),
  storageType: StorageTypeSchema.optional(),
  storageLabelAr: z.string().max(80).optional(),
  storageLabelEn: z.string().max(80).optional(),
  itemTemplate: SectionTemplateIdSchema.optional(),
  formFields: z.array(SectionFieldKeySchema).max(12).optional(),
  searchBoost: z.number().finite().min(-50).max(200).optional(),
  sortOrder: z.number().finite().min(0).max(999).optional(),
  showInNav: z.boolean().optional(),
  isVisible: z.boolean().optional(),
}).passthrough();

export const PreauthorizeUserSchema = z.object({
  discordId: z.string().trim().regex(/^\d{15,25}$/, 'Invalid Discord user ID'),
  displayName: z.string().trim().max(80).optional(),
  role: AppRoleSchema.default('member'),
});

export const UpdateUserRoleSchema = z.object({
  role: AppRoleSchema,
  isActive: z.boolean().default(true),
});

export const BlogPostInputSchema = z.object({
  titleAr: z.string().max(220).optional(),
  titleEn: z.string().max(220).optional(),
  slug: z.string().max(120).optional(),
  categoryId: z.string().max(64).optional(),
  excerptAr: z.string().max(600).optional(),
  excerptEn: z.string().max(600).optional(),
  contentAr: z.string().max(60000).optional(),
  contentEn: z.string().max(60000).optional(),
  coverImageUrl: z.string().max(600).optional(),
  tags: z.union([z.array(z.string().max(40)).max(20), z.string().max(600)]).optional(),
  isPinned: z.boolean().optional(),
  isPublished: z.boolean().optional(),
}).passthrough();

export const BlogCategoryInputSchema = z.object({
  id: z.string().max(64).optional(),
  labelAr: z.string().trim().min(1).max(80),
  labelEn: z.string().trim().min(1).max(80),
  sortOrder: z.number().finite().min(0).max(999).optional(),
});

export const BlogSettingsInputSchema = z.object({
  titleAr: z.string().max(120).optional(),
  titleEn: z.string().max(120).optional(),
  subtitleAr: z.string().max(300).optional(),
  subtitleEn: z.string().max(300).optional(),
  discordInviteUrl: z.string().max(300).optional(),
  allowedRoles: z.array(AppRoleSchema).optional(),
  allowedUsers: z
    .array(
      z.object({
        discordId: z.string().trim().min(1).max(32),
        label: z.string().max(80).optional(),
        blogRole: BlogRoleSchema,
      }).passthrough(),
    )
    .optional(),
}).passthrough();

export function formatZodError(err: z.ZodError): string {
  const first = err.issues[0];
  if (!first) return 'Invalid request payload';
  const path = first.path.length ? `${first.path.join('.')}: ` : '';
  return `${path}${first.message}`;
}
