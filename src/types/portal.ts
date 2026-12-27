export type Language = 'ar' | 'en';

export type CategoryId = string;

export type StorageType = 'text' | 'external_link' | 'external_image';

export type SectionTemplateId =
  | 'commands'
  | 'image_id'
  | 'skin_image_id'
  | 'file_download'
  | 'file_download_id'
  | 'custom';

export type SectionFieldKey =
  | 'title'
  | 'command'
  | 'shortcuts'
  | 'code'
  | 'itemId'
  | 'imageUrl'
  | 'downloadUrl'
  | 'description'
  | 'tags';

export type SubTypeId =
  | 'general'
  | 'intro'
  | 'client'
  | 'server'
  | 'vehicle'
  | 'weapon'
  | 'building'
  | 'interior'
  | 'skin'
  | 'map';

export type AppRole = 'admin' | 'editor' | 'moderator' | 'member';

export interface PortalSection {
  id: string;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
  descAr: string;
  descEn: string;
  storageType: StorageType;
  storageLabelAr: string;
  storageLabelEn: string;
  itemTemplate?: SectionTemplateId;
  formFields?: SectionFieldKey[];
  searchBoost: number;
  sortOrder: number;
  showInNav: boolean;
  isVisible: boolean;
  updatedAtMs: number;
}

export interface SiteContent {
  brandAr: string;
  brandEn: string;
  heroKickerAr: string;
  heroKickerEn: string;
  heroTitleAr: string;
  heroTitleEn: string;
  heroSubtitleAr: string;
  heroSubtitleEn: string;
  heroImageUrl: string;
  heroPrimaryBtnAr: string;
  heroPrimaryBtnEn: string;
  heroSearchPlaceholderAr: string;
  heroSearchPlaceholderEn: string;
  priorityNoteAr: string;
  priorityNoteEn: string;
  sectionsHeadingAr: string;
  sectionsHeadingEn: string;
  sectionsSubtitleAr: string;
  sectionsSubtitleEn: string;
  latestHeadingAr: string;
  latestHeadingEn: string;
  customPagesHeadingAr: string;
  customPagesHeadingEn: string;
  discordTitleAr: string;
  discordTitleEn: string;
  discordDescAr: string;
  discordDescEn: string;
  discordImageUrl: string;
  footerTaglineAr: string;
  footerTaglineEn: string;
  footerNoteAr: string;
  footerNoteEn: string;
  updatedBy: string;
  updatedAtMs: number;
}

export interface CatalogItem {
  id: string;
  category: CategoryId;
  subType: SubTypeId;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  contentText: string;
  commandSyntax: string;
  shortcuts?: string[];
  codeSnippet?: string;
  itemCodeId?: string;
  externalUrl: string;
  sourcePageUrl?: string;
  previewImageUrl: string;
  tags: string[];
  searchPriority: number;
  isPublished: boolean;
  authorId: string;
  authorName: string;
  viewsCount: number;
  downloadsCount: number;
  createdAtMs: number;
  updatedAtMs: number;
  source?: 'firestore' | 'starter';
}

export interface CustomPage {
  id: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  coverImageUrl: string;
  isPublished: boolean;
  showInNav: boolean;
  authorId: string;
  authorName: string;
  createdAtMs: number;
  updatedAtMs: number;
  source?: 'firestore' | 'starter';
}

export interface TeamUser {
  uid: string;
  displayName: string;
  email?: string;
  discordId: string;
  discordUsername: string;
  avatarUrl: string;
  role: AppRole;
  isActive: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SiteSettings {
  guildInviteUrl: string;
  serverNameAr: string;
  serverNameEn: string;
  guildId: string;
  adminRoleId?: string;
  editorRoleId?: string;
  modRoleId?: string;
  adminRoleLabel: string;
  editorRoleLabel: string;
  modRoleLabel: string;
  updatedBy: string;
  updatedAtMs: number;
}

export interface DiscordUserProfile {
  id: string;
  username: string;
  globalName: string;
  email: string | null;
  avatarUrl: string | null;
  roleIds: string[];
  mappedRole: AppRole;
  isAdmin?: boolean;
  isMod?: boolean;
  guildId: string | null;
  guildRoleSynced: boolean;
  lastSyncedAt: string;
}

export interface OAuthConfigInfo {
  discordConfigured: boolean;
  guildRoleSyncEnabled: boolean;
  callbackUrl: string;
}

export interface DiscordServerStatus {
  status: 'online' | 'offline' | 'unconfigured';
  source: 'bot' | 'invite' | 'none';
  serverName: string | null;
  serverIconUrl: string | null;
  totalMembers: number | null;
  onlineMembers: number | null;
  offlineMembers: number | null;
  totalBots: number | null;
  onlineBots: number | null;
  offlineBots: number | null;
  botsStatus: 'ready' | 'connecting' | 'needs_bot' | 'missing_intents' | 'unavailable';
  checkedAtMs: number;
  message?: string;
}

export interface DiscordEnvDiagnostics {
  clientIdSet: boolean;
  clientSecretSet: boolean;
  botTokenSet: boolean;
  guildIdSet: boolean;
  adminRoleIdSet: boolean;
  editorRoleIdSet: boolean;
  modRoleIdSet: boolean;
  adminUserIdsSet: boolean;
}
