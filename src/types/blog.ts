import type { AppRole } from './portal';

export type BlogRole = 'author' | 'editor' | 'admin';

export interface BlogCategory {
  id: string;
  labelAr: string;
  labelEn: string;
  sortOrder: number;
}

export interface BlogPost {
  id: string;
  slug: string;
  categoryId: string;
  titleAr: string;
  titleEn: string;
  excerptAr: string;
  excerptEn: string;
  contentAr: string;
  contentEn: string;
  coverImageUrl: string;
  tags: string[];
  isPinned: boolean;
  isPublished: boolean;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  viewsCount: number;
  readingMinutes: number;
  createdAtMs: number;
  updatedAtMs: number;
  publishedAtMs: number | null;
}

export interface BlogAccessUser {
  discordId: string;
  label: string;
  blogRole: BlogRole;
  addedAtMs: number;
  addedBy: string;
}

export interface BlogSettings {
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  discordInviteUrl: string;
  allowedRoles: AppRole[];
  allowedUsers: BlogAccessUser[];
  updatedAtMs: number;
  updatedBy: string;
}

export interface BlogPublicResponse {
  version: number;
  settings: {
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
    discordInviteUrl: string;
  };
  categories: BlogCategory[];
  posts: BlogPost[];
}

export interface BlogAccessStatus {
  authenticated: boolean;
  blogRole: BlogRole | null;
  canPublish: boolean;
  canEditAll: boolean;
  canManageAccess: boolean;
}

export interface BlogManageOverviewResponse {
  blogRole: BlogRole;
  settings: BlogSettings;
  categories: BlogCategory[];
  posts: BlogPost[];
}
