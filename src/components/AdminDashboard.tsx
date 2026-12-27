import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  LayoutTemplate,
  Layers,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  getText,
  ROLE_LABELS,
  SUBTYPE_LABELS,
  UI_COPY,
} from '../data/i18n';
import { copyTextSafe } from '../lib/clipboard';
import { matchesTokenGroups, normalizeSearchText, tokenizeSearchGroups } from '../lib/search';
import { isValidSafeUrl } from '../lib/validation';
import {
  ALL_SECTION_FIELDS,
  getTemplatePreset,
  resolveSectionFormFields,
  SECTION_FIELD_META,
  SECTION_TEMPLATE_PRESETS,
} from '../lib/sectionTemplates';
import { fetchPublicBlog } from '../services/blogApi';
import {
  deletePortalItem,
  deletePortalPage,
  deletePortalSection,
  deletePortalUser,
  emitPortalSync,
  fetchAdminDiscordDiagnostics,
  fetchAdminPortalData,
  fetchAdminServerStatus,
  fetchObjectsCatalog,
  preauthorizePortalUser,
  savePortalDiscordSettings,
  savePortalItem,
  savePortalPage,
  savePortalSection,
  savePortalSiteContent,
  subscribePortalSync,
  syncAllDiscordRoles,
  togglePortalItemPublished,
  togglePortalPagePublished,
  updatePortalUserRole,
  type ObjectsCatalogResponse,
  type PortalSyncScope,
} from '../services/portalApi';
import type {
  AppRole,
  CatalogItem,
  CategoryId,
  CustomPage,
  DiscordEnvDiagnostics,
  DiscordServerStatus,
  DiscordUserProfile,
  Language,
  OAuthConfigInfo,
  PortalSection,
  SectionFieldKey,
  SectionTemplateId,
  SiteContent,
  SiteSettings,
  StorageType,
  TeamUser,
} from '../types/portal';
import { AdminSkeleton } from './AdminSkeleton';
import { resolveSectionMeta } from './CatalogCard';
import { ConfirmModal } from './ConfirmModal';
import { ResilientImage } from './ResilientImage';
import { ServerStatusCard } from './ServerStatusCard';
import {
  defaultSubTypeForSection,
  getSectionIcon,
  ItemEditorModal,
  type ItemFormState,
} from './ItemEditorModal';

type AdminTab =
  | 'overview'
  | 'sections'
  | 'siteContent'
  | 'content'
  | 'pages'
  | 'users'
  | 'discord';

interface AdminDashboardProps {
  lang: Language;
  discordUser: DiscordUserProfile | null;
  oauthConfig: OAuthConfigInfo | null;
  publicSections: PortalSection[];
  siteContent: SiteContent;
  publicItems: CatalogItem[];
  publicPages: CustomPage[];
  siteSettings: SiteSettings | null;
  onRefreshPublic: () => Promise<void>;
  onRefreshAuth?: () => Promise<void>;
  onOpenAuth: () => void;
  onBackToSite: () => void;
  onDiscordRefreshRoles: () => Promise<void>;
  initialTab?: AdminTab;
}

interface SectionFormState {
  existingId?: string;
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
  itemTemplate: SectionTemplateId;
  formFields: SectionFieldKey[];
  searchBoost: number;
  sortOrder: number;
  showInNav: boolean;
  isVisible: boolean;
  shortArTouched?: boolean;
  shortEnTouched?: boolean;
}

interface PageFormState {
  existingId?: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  coverImageUrl: string;
  isPublished: boolean;
  showInNav: boolean;
}

const EMPTY_PAGE_FORM: PageFormState = {
  slug: '',
  titleAr: '',
  titleEn: '',
  bodyAr: '',
  bodyEn: '',
  coverImageUrl: '',
  isPublished: true,
  showInNav: true,
};

function toSiteContentDraft(c: SiteContent): Omit<SiteContent, 'updatedAtMs' | 'updatedBy'> {
  return {
    brandAr: c.brandAr,
    brandEn: c.brandEn,
    heroKickerAr: c.heroKickerAr,
    heroKickerEn: c.heroKickerEn,
    heroTitleAr: c.heroTitleAr,
    heroTitleEn: c.heroTitleEn,
    heroSubtitleAr: c.heroSubtitleAr,
    heroSubtitleEn: c.heroSubtitleEn,
    heroImageUrl: c.heroImageUrl,
    heroPrimaryBtnAr: c.heroPrimaryBtnAr,
    heroPrimaryBtnEn: c.heroPrimaryBtnEn,
    heroSearchPlaceholderAr: c.heroSearchPlaceholderAr,
    heroSearchPlaceholderEn: c.heroSearchPlaceholderEn,
    priorityNoteAr: c.priorityNoteAr,
    priorityNoteEn: c.priorityNoteEn,
    sectionsHeadingAr: c.sectionsHeadingAr,
    sectionsHeadingEn: c.sectionsHeadingEn,
    sectionsSubtitleAr: c.sectionsSubtitleAr,
    sectionsSubtitleEn: c.sectionsSubtitleEn,
    latestHeadingAr: c.latestHeadingAr,
    latestHeadingEn: c.latestHeadingEn,
    customPagesHeadingAr: c.customPagesHeadingAr,
    customPagesHeadingEn: c.customPagesHeadingEn,
    discordTitleAr: c.discordTitleAr,
    discordTitleEn: c.discordTitleEn,
    discordDescAr: c.discordDescAr,
    discordDescEn: c.discordDescEn,
    discordImageUrl: c.discordImageUrl,
    footerTaglineAr: c.footerTaglineAr,
    footerTaglineEn: c.footerTaglineEn,
    footerNoteAr: c.footerNoteAr,
    footerNoteEn: c.footerNoteEn,
  };
}

export function AdminDashboard({
  lang,
  discordUser,
  oauthConfig,
  publicSections,
  siteContent,
  publicItems,
  publicPages,
  siteSettings,
  onRefreshPublic,
  onRefreshAuth,
  onOpenAuth,
  onBackToSite,
  onDiscordRefreshRoles,
  initialTab,
}: AdminDashboardProps) {
  const t = UI_COPY[lang];
  const [tab, setTab] = useState<AdminTab>(initialTab || 'overview');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [contentFilter, setContentFilter] = useState<'all' | CategoryId>('all');
  const [contentSearch, setContentSearch] = useState('');

  const [sectionForm, setSectionForm] = useState<SectionFormState | null>(null);
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<PortalSection | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');

  const [itemForm, setItemForm] = useState<ItemFormState | null>(null);
  const [showSectionChooser, setShowSectionChooser] = useState(false);
  const [pageForm, setPageForm] = useState<PageFormState | null>(null);

  const [adminSections, setAdminSections] = useState<PortalSection[]>(publicSections);
  const [siteContentDraft, setSiteContentDraft] = useState(() => toSiteContentDraft(siteContent));
  const [adminItems, setAdminItems] = useState<CatalogItem[]>(publicItems);
  const [adminPages, setAdminPages] = useState<CustomPage[]>(publicPages);
  const [teamUsers, setTeamUsers] = useState<TeamUser[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [adminOverviewLoaded, setAdminOverviewLoaded] = useState(false);
  const [chartMetric, setChartMetric] = useState<'count' | 'views'>('count');
  const [objectsSummary, setObjectsSummary] = useState<ObjectsCatalogResponse | null>(null);
  const [blogSummary, setBlogSummary] = useState<{
    posts: number;
    categories: number;
    views: number;
  } | null>(null);
  const [catalogData, setCatalogData] = useState<ObjectsCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogCategory, setCatalogCategory] = useState<string>('all');
  const [catalogPage, setCatalogPage] = useState<number>(1);
  const [catalogSearchMatchCount, setCatalogSearchMatchCount] = useState<number>(0);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'item' | 'page' | 'user';
    id: string;
    label: string;
  } | null>(null);
  const [serverStatus, setServerStatus] = useState<DiscordServerStatus | null>(null);
  const [loadingServerStatus, setLoadingServerStatus] = useState(false);
  const [discordDiagnostics, setDiscordDiagnostics] = useState<DiscordEnvDiagnostics | null>(null);
  const [syncingAllDiscord, setSyncingAllDiscord] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [copiedSecretKey, setCopiedSecretKey] = useState<string | null>(null);

  const [newUserForm, setNewUserForm] = useState<{
    discordId: string;
    displayName: string;
    role: AppRole;
  }>({
    discordId: '',
    displayName: '',
    role: 'editor',
  });

  const [discordSettingsDraft, setDiscordSettingsDraft] = useState({
    guildInviteUrl: siteSettings?.guildInviteUrl || '',
    serverNameAr: siteSettings?.serverNameAr || 'سيرفر الدليل - MTA',
    serverNameEn: siteSettings?.serverNameEn || 'AL DALEL MTA Server',
    guildId: siteSettings?.guildId || '',
    adminRoleId: siteSettings?.adminRoleId || '',
    editorRoleId: siteSettings?.editorRoleId || '',
    modRoleId: siteSettings?.modRoleId || '',
    adminRoleLabel: siteSettings?.adminRoleLabel || 'Admin / مدير',
    editorRoleLabel: siteSettings?.editorRoleLabel || 'Editor / محرر',
    modRoleLabel: siteSettings?.modRoleLabel || 'Moderator / مشرف',
  });

  const effectiveRole: AppRole = discordUser?.mappedRole || 'member';
  const isAdmin = effectiveRole === 'admin';
  const isEditor = effectiveRole === 'admin' || effectiveRole === 'editor';
  const isModerator = isEditor || effectiveRole === 'moderator';
  const canPersist = Boolean(discordUser && isModerator);

  // Only seed from public props when user is not signed in with staff persistence,
  // so filtered public payloads never overwrite drafts, hidden sections, or unpublished pages.
  useEffect(() => {
    if (!canPersist) setAdminSections(publicSections);
  }, [publicSections, canPersist]);

  useEffect(() => {
    if (!canPersist) setSiteContentDraft(toSiteContentDraft(siteContent));
  }, [siteContent, canPersist]);

  useEffect(() => {
    if (!canPersist) setAdminItems(publicItems);
  }, [publicItems, canPersist]);

  useEffect(() => {
    if (!canPersist) setAdminPages(publicPages);
  }, [publicPages, canPersist]);

  useEffect(() => {
    if (!canPersist && siteSettings) {
      setDiscordSettingsDraft({
        guildInviteUrl: siteSettings.guildInviteUrl,
        serverNameAr: siteSettings.serverNameAr,
        serverNameEn: siteSettings.serverNameEn,
        guildId: siteSettings.guildId,
        adminRoleId: siteSettings.adminRoleId || '',
        editorRoleId: siteSettings.editorRoleId || '',
        modRoleId: siteSettings.modRoleId || '',
        adminRoleLabel: siteSettings.adminRoleLabel,
        editorRoleLabel: siteSettings.editorRoleLabel,
        modRoleLabel: siteSettings.modRoleLabel,
      });
    }
  }, [siteSettings, canPersist]);

  const loadAdminOverview = async () => {
    if (!canPersist) return;
    setLoadingAdmin(true);
    try {
      const data = await fetchAdminPortalData();
      if (Array.isArray(data.sections) && data.sections.length > 0) {
        setAdminSections(data.sections);
      }
      if (data.siteContent) {
        setSiteContentDraft(toSiteContentDraft(data.siteContent));
      }
      setAdminItems(data.items);
      setAdminPages(data.pages);
      if (data.users) setTeamUsers(data.users);
      if (data.settings) {
        setDiscordSettingsDraft({
          guildInviteUrl: data.settings.guildInviteUrl,
          serverNameAr: data.settings.serverNameAr,
          serverNameEn: data.settings.serverNameEn,
          guildId: data.settings.guildId,
          adminRoleId: data.settings.adminRoleId || '',
          editorRoleId: data.settings.editorRoleId || '',
          modRoleId: data.settings.modRoleId || '',
          adminRoleLabel: data.settings.adminRoleLabel,
          editorRoleLabel: data.settings.editorRoleLabel,
          modRoleLabel: data.settings.modRoleLabel,
        });
      }
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load dashboard data',
      });
    } finally {
      setLoadingAdmin(false);
      setAdminOverviewLoaded(true);
    }
  };

  const loadServerStatus = async (forceRefresh = false) => {
    if (!canPersist) {
      setServerStatus(null);
      return;
    }
    setLoadingServerStatus(true);
    try {
      const data = await fetchAdminServerStatus(forceRefresh);
      setServerStatus(data);
    } catch {
      // Keep prior state or stay silent if unauthorized
    } finally {
      setLoadingServerStatus(false);
    }
  };

  const loadDiscordDiagnostics = async () => {
    if (!discordUser || !isAdmin) {
      setDiscordDiagnostics(null);
      return;
    }
    try {
      const data = await fetchAdminDiscordDiagnostics();
      setDiscordDiagnostics(data);
    } catch {
      setDiscordDiagnostics(null);
    }
  };

  const loadObjectsSummary = async () => {
    try {
      const data = await fetchObjectsCatalog({ page: 1, limit: 1 });
      setObjectsSummary(data);
    } catch {
      // Keep prior summary silently
    }
  };

  const loadBlogSummary = async (force = false) => {
    if (!discordUser?.id) {
      setBlogSummary(null);
      return;
    }
    try {
      const data = await fetchPublicBlog({ userId: discordUser.id, force });
      setBlogSummary({
        posts: data.posts.length,
        categories: data.categories.length,
        views: data.posts.reduce((sum, p) => sum + (p.viewsCount || 0), 0),
      });
    } catch {
      // Keep prior summary silently
    }
  };

  useEffect(() => {
    void loadObjectsSummary();
  }, []);

  useEffect(() => {
    void loadBlogSummary(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discordUser?.id]);

  useEffect(() => {
    setCatalogPage(1);
  }, [catalogCategory, contentSearch, contentFilter]);

  useEffect(() => {
    if (tab !== 'content' || contentFilter !== 'objects') return;
    let cancelled = false;
    setCatalogLoading(true);
    const timer = window.setTimeout(() => {
      fetchObjectsCatalog({
        category: catalogCategory,
        q: contentSearch,
        page: catalogPage,
        limit: 24,
      })
        .then((res) => {
          if (cancelled) return;
          setCatalogData(res);
          setObjectsSummary((prev) => prev || res);
        })
        .catch(() => {
          if (!cancelled) setCatalogData(null);
        })
        .finally(() => {
          if (!cancelled) setCatalogLoading(false);
        });
    }, contentSearch.trim() ? 180 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tab, contentFilter, catalogCategory, contentSearch, catalogPage]);

  useEffect(() => {
    const trimmed = contentSearch.trim();
    if (tab !== 'content' || contentFilter !== 'all' || !trimmed) {
      setCatalogSearchMatchCount(0);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchObjectsCatalog({ category: 'all', q: trimmed, page: 1, limit: 1 })
        .then((res) => {
          if (!cancelled) setCatalogSearchMatchCount(res.filteredTotal);
        })
        .catch(() => {
          if (!cancelled) setCatalogSearchMatchCount(0);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tab, contentFilter, contentSearch]);

  useEffect(() => {
    if (!canPersist) return;
    return subscribePortalSync((scope) => {
      void loadAdminOverview();
      void loadObjectsSummary();
      void loadBlogSummary(true);
      if (scope === 'all' || scope === 'settings') {
        void loadServerStatus(false);
        if (isAdmin) void loadDiscordDiagnostics();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPersist, isAdmin, discordUser?.id]);

  useEffect(() => {
    if (canPersist) {
      void loadAdminOverview();
      void loadServerStatus(false);
      if (isAdmin) {
        void loadDiscordDiagnostics();
      } else {
        setDiscordDiagnostics(null);
      }
    } else {
      setAdminOverviewLoaded(false);
      setServerStatus(null);
      setDiscordDiagnostics(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPersist, discordUser?.id, effectiveRole]);

  const defaultSectionId = adminSections[0]?.id || 'commands';

  const makeEmptyItemForm = (category = defaultSectionId): ItemFormState => {
    const targetSec = adminSections.find((s) => s.id === category);
    return {
      category,
      subType: defaultSubTypeForSection(targetSec),
      titleAr: '',
      titleEn: '',
      summaryAr: '',
      summaryEn: '',
      contentText: '',
      commandSyntax: '',
      shortcutsInput: '',
      codeSnippet: '',
      itemCodeId: '',
      externalUrl: '',
      sourcePageUrl: '',
      previewImageUrl: '',
      tagsInput: '',
      searchPriority: 85,
      isPublished: true,
    };
  };

  const makeEmptySectionForm = (): SectionFormState => {
    const preset = getTemplatePreset('file_download');
    return {
      id: '',
      labelAr: '',
      labelEn: '',
      shortAr: '',
      shortEn: '',
      descAr: '',
      descEn: '',
      storageType: preset.storageType,
      storageLabelAr: preset.storageLabelAr,
      storageLabelEn: preset.storageLabelEn,
      itemTemplate: preset.id,
      formFields: [...preset.fields],
      searchBoost: preset.searchBoost,
      sortOrder: adminSections.length + 1,
      showInNav: true,
      isVisible: true,
    };
  };

  const objectsTotal = objectsSummary?.total || 0;

  const stats = useMemo(() => {
    const visibleSections = adminSections.filter((s) => s.isVisible);
    const visibleSectionIds = new Set(visibleSections.map((s) => s.id));
    const activeItems = adminItems.filter(
      (i) => i.isPublished && visibleSectionIds.has(i.category),
    );
    const totalViews = adminItems.reduce((sum, i) => sum + i.viewsCount, 0);
    const totalDownloads = adminItems.reduce((sum, i) => sum + i.downloadsCount, 0);
    const textSections = visibleSections.filter((s) => s.storageType === 'text');
    const textSectionIds = new Set(textSections.map((s) => s.id));
    const linkedCatalogTotal = visibleSectionIds.has('objects') ? objectsTotal : 0;
    const textStatLabel =
      textSections.length === 1
        ? getText(
            lang,
            textSections[0].shortAr || textSections[0].labelAr,
            textSections[0].shortEn || textSections[0].labelEn,
          )
        : t.statCommands;
    const textCount = activeItems.filter((i) => textSectionIds.has(i.category)).length;
    const textBreakdown =
      textSections.length > 1
        ? textSections
            .map((sec) => {
              const secCount = activeItems.filter((i) => i.category === sec.id).length;
              const secLabel = getText(
                lang,
                sec.shortAr || sec.labelAr,
                sec.shortEn || sec.labelEn,
              );
              return `${secCount.toLocaleString()} ${secLabel}`;
            })
            .join(' · ')
        : undefined;
    const externalDbCount = activeItems.length - textCount;
    const externalCount = externalDbCount + linkedCatalogTotal;
    const totalItems = activeItems.length + linkedCatalogTotal;
    const chartData = adminSections.map((sec) => {
      const catItems = adminItems.filter((i) => i.category === sec.id);
      const catalogCount = sec.id === 'objects' ? objectsTotal : 0;
      return {
        name: getText(lang, sec.shortAr || sec.labelAr, sec.shortEn || sec.labelEn),
        count: catItems.length + catalogCount,
        customCount: catItems.length,
        catalogCount,
        views: catItems.reduce((s, i) => s + i.viewsCount, 0),
      };
    });
    return {
      visibleSectionsCount: visibleSections.length,
      visibleDbItemsCount: activeItems.length,
      totalItems,
      linkedCatalogTotal,
      totalViews,
      totalDownloads,
      textCount,
      textStatLabel,
      textBreakdown,
      externalDbCount,
      externalCount,
      chartData,
    };
  }, [adminItems, adminSections, objectsTotal, lang, t.statCommands]);

  const filteredItems = useMemo(() => {
    const groups = tokenizeSearchGroups(contentSearch);
    return adminItems.filter((item) => {
      if (contentFilter !== 'all' && item.category !== contentFilter) return false;
      if (groups.length === 0) return true;
      const hay = normalizeSearchText(
        [
          item.titleAr,
          item.titleEn,
          item.summaryAr,
          item.summaryEn,
          item.commandSyntax,
          ...(item.shortcuts || []),
          item.codeSnippet || '',
          item.itemCodeId || '',
          item.category,
          ...item.tags,
        ].join(' '),
      );
      return matchesTokenGroups(hay, groups);
    });
  }, [adminItems, contentFilter, contentSearch]);

  const flash = (kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const syncAfterMutation = async (scope: PortalSyncScope = 'content') => {
    await Promise.all([
      loadAdminOverview(),
      loadObjectsSummary(),
      loadBlogSummary(true),
      onRefreshPublic(),
    ]);
    emitPortalSync(scope);
  };

  // ================= SECTIONS HANDLERS =================
  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionForm || !isAdmin) return;
    setBusy(true);
    try {
      const { shortArTouched: _sat, shortEnTouched: _set, ...payload } = sectionForm;
      await savePortalSection(payload);
      setSectionForm(null);
      await syncAfterMutation('all');
      flash('ok', lang === 'ar' ? 'تم حفظ القسم بنجاح.' : 'Section saved successfully.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to save section');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickToggleSection = async (
    sec: PortalSection,
    patch: { isVisible?: boolean; showInNav?: boolean },
  ) => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      await savePortalSection({
        existingId: sec.id,
        labelAr: sec.labelAr,
        labelEn: sec.labelEn,
        shortAr: sec.shortAr,
        shortEn: sec.shortEn,
        descAr: sec.descAr,
        descEn: sec.descEn,
        storageType: sec.storageType,
        storageLabelAr: sec.storageLabelAr,
        storageLabelEn: sec.storageLabelEn,
        itemTemplate: sec.itemTemplate,
        formFields: sec.formFields,
        searchBoost: sec.searchBoost,
        sortOrder: sec.sortOrder,
        showInNav: patch.showInNav ?? sec.showInNav,
        isVisible: patch.isVisible ?? sec.isVisible,
      });
      await syncAfterMutation('all');
      flash('ok', lang === 'ar' ? 'تم تحديث إعدادات القسم.' : 'Section updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteSection = async () => {
    if (!deleteSectionTarget || !isAdmin) return;
    setBusy(true);
    try {
      const linkedCount = adminItems.filter((i) => i.category === deleteSectionTarget.id).length;
      await deletePortalSection(
        deleteSectionTarget.id,
        linkedCount > 0 ? reassignTargetId : undefined,
      );
      setDeleteSectionTarget(null);
      setReassignTargetId('');
      await syncAfterMutation('all');
      flash('ok', lang === 'ar' ? 'تم حذف القسم بنجاح.' : 'Section deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  // ================= SITE CONTENT HANDLER =================
  const handleSaveSiteContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBusy(true);
    try {
      await savePortalSiteContent(siteContentDraft);
      await syncAfterMutation();
      flash(
        'ok',
        lang === 'ar'
          ? 'تم حفظ محتوى الموقع والصفحة الرئيسية بنجاح.'
          : 'Site content saved successfully.',
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to save site content');
    } finally {
      setBusy(false);
    }
  };

  // ================= ITEMS HANDLERS =================
  const handleSaveItem = async ({
    keepOpen,
    overrideTagsInput,
    overrideShortcutsInput,
  }: {
    keepOpen: boolean;
    overrideTagsInput?: string;
    overrideShortcutsInput?: string;
  }) => {
    if (!itemForm || !isEditor) return;
    setBusy(true);
    try {
      const normalizedTitleAr = itemForm.titleAr.trim() || itemForm.titleEn.trim();
      const normalizedTitleEn = itemForm.titleEn.trim() || itemForm.titleAr.trim();
      const normalizedSummaryAr = itemForm.summaryAr.trim() || itemForm.summaryEn.trim();
      const normalizedSummaryEn = itemForm.summaryEn.trim() || itemForm.summaryAr.trim();
      await savePortalItem({
        ...itemForm,
        tagsInput: overrideTagsInput !== undefined ? overrideTagsInput : itemForm.tagsInput,
        shortcutsInput:
          overrideShortcutsInput !== undefined
            ? overrideShortcutsInput
            : itemForm.shortcutsInput,
        titleAr: normalizedTitleAr,
        titleEn: normalizedTitleEn,
        summaryAr: normalizedSummaryAr,
        summaryEn: normalizedSummaryEn,
      });
      if (keepOpen) {
        const nextForm = makeEmptyItemForm(itemForm.category);
        nextForm.subType = itemForm.subType;
        nextForm.isPublished = itemForm.isPublished;
        setItemForm(nextForm);
      } else {
        setItemForm(null);
      }
      await syncAfterMutation();
      flash(
        'ok',
        keepOpen
          ? lang === 'ar'
            ? 'تم الحفظ — يمكنك إضافة العنصر التالي الآن.'
            : 'Saved — ready to add the next entry.'
          : lang === 'ar'
            ? 'تم حفظ العنصر بنجاح.'
            : 'Entry saved successfully.',
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to save entry');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateItem = (item: CatalogItem) => {
    setItemForm({
      category: item.category,
      subType: item.subType,
      titleAr: `${item.titleAr} (نسخة)`,
      titleEn: `${item.titleEn} (Copy)`,
      summaryAr: item.summaryAr,
      summaryEn: item.summaryEn,
      contentText: item.contentText,
      commandSyntax: item.commandSyntax,
      shortcutsInput: (item.shortcuts || []).join(', '),
      codeSnippet: item.codeSnippet || '',
      itemCodeId: item.itemCodeId || '',
      externalUrl: item.externalUrl,
      sourcePageUrl: item.sourcePageUrl || '',
      previewImageUrl: item.previewImageUrl,
      tagsInput: item.tags.join(', '),
      searchPriority: item.searchPriority,
      isPublished: false,
    });
  };

  const handleTogglePublish = async (item: CatalogItem) => {
    if (!canPersist) return;
    setBusy(true);
    try {
      await togglePortalItemPublished(item.id, !item.isPublished);
      await syncAfterMutation();
      flash('ok', lang === 'ar' ? 'تم تحديث حالة النشر.' : 'Publish state updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    if (!isEditor) return;
    setBusy(true);
    try {
      await deletePortalItem(id);
      await syncAfterMutation();
      flash('ok', lang === 'ar' ? 'تم حذف العنصر.' : 'Entry deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  // ================= PAGES HANDLERS =================
  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pageForm || !isEditor) return;
    setBusy(true);
    try {
      await savePortalPage(pageForm);
      setPageForm(null);
      await syncAfterMutation();
      flash('ok', lang === 'ar' ? 'تم حفظ الصفحة المخصصة.' : 'Custom page saved.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to save page');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePagePublish = async (pg: CustomPage) => {
    if (!canPersist) return;
    setBusy(true);
    try {
      await togglePortalPagePublished(pg.id, !pg.isPublished);
      await syncAfterMutation();
      flash('ok', lang === 'ar' ? 'تم تحديث حالة نشر الصفحة.' : 'Page publish state updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePage = async (id: string) => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      await deletePortalPage(id);
      await syncAfterMutation();
      flash('ok', lang === 'ar' ? 'تم حذف الصفحة.' : 'Page deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  // ================= USERS HANDLERS =================
  const handlePreauthorizeUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBusy(true);
    try {
      await preauthorizePortalUser(newUserForm);
      setNewUserForm({ discordId: '', displayName: '', role: 'editor' });
      await Promise.all([loadAdminOverview(), onRefreshAuth?.().catch(() => undefined)]);
      emitPortalSync('auth');
      flash(
        'ok',
        lang === 'ar'
          ? 'تمت إضافة/تخويل معرّف Discord بنجاح.'
          : 'Discord user ID pre-authorized successfully.',
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to add user');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleUpdate = async (user: TeamUser, nextRole: AppRole, nextActive: boolean) => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      await updatePortalUserRole(user.uid, nextRole, nextActive);
      await Promise.all([loadAdminOverview(), onRefreshAuth?.().catch(() => undefined)]);
      emitPortalSync('auth');
      flash('ok', lang === 'ar' ? 'تم تحديث صلاحية المستخدم.' : 'User role updated.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Role update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (uid: string) => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      await deletePortalUser(uid);
      await Promise.all([loadAdminOverview(), onRefreshAuth?.().catch(() => undefined)]);
      emitPortalSync('auth');
      flash('ok', lang === 'ar' ? 'تم حذف المستخدم.' : 'User deleted.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    try {
      if (target.kind === 'item') {
        await handleDeleteItem(target.id);
      } else if (target.kind === 'page') {
        await handleDeletePage(target.id);
      } else if (target.kind === 'user') {
        await handleDeleteUser(target.id);
      }
    } finally {
      setConfirmDelete(null);
    }
  };

  const handleSaveDiscordSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBusy(true);
    try {
      await savePortalDiscordSettings(discordSettingsDraft);
      await syncAfterMutation('all');
      await onRefreshAuth?.().catch(() => undefined);
      void loadServerStatus(true);
      void loadDiscordDiagnostics();
      flash('ok', lang === 'ar' ? 'تم حفظ إعدادات Discord.' : 'Discord settings saved.');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshAllDiscordKeys = async () => {
    if (!isAdmin || syncingAllDiscord) return;
    setSyncingAllDiscord(true);
    try {
      const [syncRes] = await Promise.all([
        syncAllDiscordRoles(),
        loadDiscordDiagnostics(),
        loadServerStatus(true),
        loadAdminOverview(),
        onRefreshPublic(),
        onDiscordRefreshRoles().catch(() => undefined),
      ]);
      await onRefreshAuth?.().catch(() => undefined);
      emitPortalSync('all');
      if (!syncRes.botConfigured || !syncRes.guildIdConfigured) {
        flash(
          'err',
          lang === 'ar'
            ? 'تم تحديث حالة المفاتيح، لكن مزامنة كل الأعضاء تحتاج DISCORD_BOT_TOKEN و DISCORD_GUILD_ID.'
            : 'Diagnostics refreshed, but bulk role sync requires DISCORD_BOT_TOKEN and DISCORD_GUILD_ID.',
        );
      } else {
        flash(
          'ok',
          lang === 'ar'
            ? `تم تحديث جميع المفاتيح ومزامنة الصلاحيات (فُحص ${syncRes.checkedCount} عضو، وتحدّث ${syncRes.updatedCount}).`
            : `All keys refreshed & roles synced (${syncRes.checkedCount} checked, ${syncRes.updatedCount} updated).`,
        );
      }
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to refresh keys and roles');
    } finally {
      setSyncingAllDiscord(false);
    }
  };

  const callbackUrl = `${window.location.origin}/auth/callback`;

  const navItems: { id: AdminTab; label: string; icon: typeof BarChart3 }[] = [
    { id: 'overview', label: t.tabOverview, icon: BarChart3 },
    { id: 'sections', label: lang === 'ar' ? 'الأقسام' : 'Sections', icon: FolderKanban },
    {
      id: 'siteContent',
      label: lang === 'ar' ? 'محتوى الموقع' : 'Site Content',
      icon: LayoutTemplate,
    },
    { id: 'content', label: t.tabContent, icon: Layers },
    { id: 'pages', label: t.tabPages, icon: FileText },
    { id: 'users', label: t.tabUsers, icon: Users },
    { id: 'discord', label: t.tabDiscord, icon: Shield },
  ];

  const deleteLinkedCount = deleteSectionTarget
    ? adminItems.filter((i) => i.category === deleteSectionTarget.id).length
    : 0;

  return (
    <div className="min-h-[100dvh] bg-[#0B0C0E] text-[#F4F1EA] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-e border-[#272930] bg-[#141518] flex flex-col safe-pt">
        <div className="p-5 border-b border-[#272930] flex items-center justify-between gap-3">
          <div>
            <p className="font-display-gta text-xl font-extrabold tracking-tight text-[#E89B2D]">
              {getText(lang, siteContentDraft.brandAr, siteContentDraft.brandEn) || t.brand}
            </p>
            <p className="text-xs text-[#A19E95] mt-0.5">{t.adminDashboardTitle}</p>
          </div>
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-1 text-xs text-[#A19E95] hover:text-[#F4F1EA] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            {t.backToSite}
          </button>
        </div>

        <nav className="flex lg:flex-col overflow-x-auto scroll-thin scroll-momentum lg:overflow-visible p-3 gap-1">
          {navItems.map((nav) => {
            const Icon = nav.icon;
            const active = tab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setTab(nav.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 text-start ${
                  active
                    ? 'bg-[#E89B2D] text-[#0B0C0E]'
                    : 'text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {nav.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-4 border-t border-[#272930] hidden lg:block space-y-2 text-xs">
          <p className="text-[#F4F1EA] font-semibold truncate">
            {discordUser?.globalName || t.signIn}
          </p>
          <p className="text-[#A19E95]">
            {discordUser
              ? `${ROLE_LABELS[effectiveRole][lang]} · @${discordUser.username}`
              : 'Discord OAuth2'}
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="text-[#E89B2D] hover:underline font-medium"
          >
            {discordUser
              ? lang === 'ar'
                ? 'إدارة حساب Discord'
                : 'Manage Discord Account'
              : t.discordLoginBtn}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="px-6 py-4 border-b border-[#272930] bg-[#0B0C0E] flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-[#A19E95]">
            <span>{t.adminDashboardTitle}</span>
            <span className="mx-2" aria-hidden="true">/</span>
            <span className="text-[#F4F1EA] font-semibold">
              {navItems.find((n) => n.id === tab)?.label}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {!discordUser && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                {t.discordLoginBtn}
              </button>
            )}
            {tab === 'sections' && isAdmin && discordUser && (
              <button
                type="button"
                onClick={() => setSectionForm(makeEmptySectionForm())}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                {lang === 'ar' ? 'إضافة قسم جديد' : 'Add Section'}
              </button>
            )}
            {tab === 'content' && isEditor && discordUser && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (contentFilter !== 'all') {
                      setShowSectionChooser(false);
                      setItemForm(makeEmptyItemForm(contentFilter));
                    } else {
                      setShowSectionChooser((v) => !v);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  {contentFilter !== 'all'
                    ? (() => {
                        const sec = adminSections.find((s) => s.id === contentFilter);
                        const label = sec
                          ? getText(lang, sec.shortAr || sec.labelAr, sec.shortEn || sec.labelEn)
                          : '';
                        return lang === 'ar' ? `إضافة في ${label}` : `Add to ${label}`;
                      })()
                    : t.addNewItem}
                </button>
                {contentFilter === 'all' && showSectionChooser && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setShowSectionChooser(false)}
                    />
                    <div className="absolute end-0 mt-2 z-40 w-64 rounded-xl border border-[#272930] bg-[#141518] shadow-2xl p-2 space-y-1">
                      <p className="px-2.5 py-1.5 text-[11px] font-semibold text-[#A19E95]">
                        {lang === 'ar' ? 'اختر القسم أولاً' : 'Choose a section first'}
                      </p>
                      {adminSections.map((sec) => {
                        const Icon = getSectionIcon(sec);
                        const preset = getTemplatePreset(sec.itemTemplate);
                        return (
                          <button
                            key={sec.id}
                            type="button"
                            onClick={() => {
                              setShowSectionChooser(false);
                              setItemForm(makeEmptyItemForm(sec.id));
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[#1B1D21] text-start transition-colors"
                          >
                            <Icon className="w-4 h-4 text-[#E89B2D] shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#F4F1EA] truncate">
                                {getText(lang, sec.shortAr || sec.labelAr, sec.shortEn || sec.labelEn)}
                              </p>
                              <p className="text-[10px] text-[#A19E95] truncate">
                                {getText(lang, preset.hintAr, preset.hintEn)}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
            {tab === 'pages' && isEditor && discordUser && (
              <button
                type="button"
                onClick={() => setPageForm({ ...EMPTY_PAGE_FORM })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                {t.addNewPage}
              </button>
            )}
          </div>
        </header>

        <div className="p-6 space-y-6 max-w-6xl w-full">
          {notice && (
            <div
              role="status"
              className={`px-4 py-3 rounded-xl border text-sm ${
                notice.kind === 'ok'
                  ? 'border-[#3B8A57]/60 bg-[#3B8A57]/10 text-[#F4F1EA]'
                  : 'border-[#DC4C46]/60 bg-[#DC4C46]/10 text-[#F4F1EA]'
              }`}
            >
              {notice.text}
            </div>
          )}

          {!canPersist && (
            <div className="px-5 py-4 rounded-xl border border-[#E89B2D]/40 bg-[#141518] text-sm text-[#A19E95] flex flex-wrap items-center justify-between gap-4">
              <p className="max-w-2xl leading-relaxed">
                {discordUser ? t.memberRoleNotice : t.authNeededForWrite}
              </p>
              {!discordUser && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {t.discordLoginBtn}
                </button>
              )}
            </div>
          )}

          {canPersist && !adminOverviewLoaded ? (
            <AdminSkeleton
              variant={
                tab === 'overview'
                  ? 'overview'
                  : tab === 'siteContent'
                    ? 'form'
                    : tab === 'discord'
                      ? 'discord'
                      : 'table'
              }
            />
          ) : (
            <>
          {/* TAB: OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              {canPersist && (
                <ServerStatusCard
                  lang={lang}
                  status={serverStatus}
                  loading={loadingServerStatus}
                  variant="card"
                  canConfigure={isAdmin}
                  onRefresh={() => void loadServerStatus(true)}
                  onOpenSettings={() => setTab('discord')}
                />
              )}

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    label: lang === 'ar' ? 'الأقسام المتاحة' : 'Active Sections',
                    value: stats.visibleSectionsCount,
                    note:
                      stats.visibleSectionsCount < adminSections.length
                        ? lang === 'ar'
                          ? `${stats.visibleSectionsCount} ظاهر من أصل ${adminSections.length}`
                          : `${stats.visibleSectionsCount} visible of ${adminSections.length}`
                        : undefined,
                  },
                  {
                    label: t.statTotalItems,
                    value: stats.totalItems,
                    note:
                      stats.linkedCatalogTotal > 0
                        ? lang === 'ar'
                          ? `${stats.visibleDbItemsCount.toLocaleString()} قاعدة بيانات + ${stats.linkedCatalogTotal.toLocaleString()} أبجكت`
                          : `${stats.visibleDbItemsCount.toLocaleString()} DB + ${stats.linkedCatalogTotal.toLocaleString()} catalog`
                        : undefined,
                  },
                  {
                    label: stats.textStatLabel,
                    value: stats.textCount,
                    note: stats.textBreakdown,
                  },
                  {
                    label: t.statExternalFiles,
                    value: stats.externalCount,
                    note:
                      stats.linkedCatalogTotal > 0
                        ? lang === 'ar'
                          ? `${stats.externalDbCount.toLocaleString()} ملف وصورة + ${stats.linkedCatalogTotal.toLocaleString()} أبجكت`
                          : `${stats.externalDbCount.toLocaleString()} assets + ${stats.linkedCatalogTotal.toLocaleString()} catalog`
                        : undefined,
                  },
                  {
                    label: lang === 'ar' ? 'إجمالي التحميلات' : 'Total Downloads',
                    value: stats.totalDownloads,
                    note:
                      stats.totalViews > 0
                        ? lang === 'ar'
                          ? `${stats.totalViews.toLocaleString()} مشاهدة مسجلة`
                          : `${stats.totalViews.toLocaleString()} recorded views`
                        : undefined,
                  },
                  {
                    label: lang === 'ar' ? 'مقالات المدونة' : 'Blog Articles',
                    value: blogSummary?.posts ?? 0,
                    note: blogSummary
                      ? lang === 'ar'
                        ? `${blogSummary.categories} تصنيفات منشورة`
                        : `${blogSummary.categories} published categories`
                      : undefined,
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-[#272930] bg-[#141518] p-5"
                  >
                    <p className="text-xs text-[#A19E95]">{stat.label}</p>
                    <p className="text-3xl font-bold text-[#F4F1EA] mt-2 tabular-nums">
                      {stat.value.toLocaleString()}
                    </p>
                    {stat.note && (
                      <p className="text-[11px] text-[#A19E95] mt-1.5 tabular-nums">{stat.note}</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isAdmin && discordUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('sections');
                      setSectionForm(makeEmptySectionForm());
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#272930] bg-[#141518] hover:border-[#E89B2D] text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <FolderKanban className="w-4 h-4 text-[#E89B2D]" />
                    {lang === 'ar' ? 'قسم جديد' : 'New Section'}
                  </button>
                )}
                {isEditor && discordUser && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('content');
                        setContentFilter('all');
                        setShowSectionChooser(true);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#272930] bg-[#141518] hover:border-[#E89B2D] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Layers className="w-4 h-4 text-[#E89B2D]" />
                      {t.addNewItem}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('pages');
                        setPageForm({ ...EMPTY_PAGE_FORM });
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#272930] bg-[#141518] hover:border-[#E89B2D] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-4 h-4 text-[#E89B2D]" />
                      {t.addNewPage}
                    </button>
                  </>
                )}
                {isAdmin && discordUser && (
                  <button
                    type="button"
                    onClick={() => setTab('siteContent')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#272930] bg-[#141518] hover:border-[#E89B2D] text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <LayoutTemplate className="w-4 h-4 text-[#E89B2D]" />
                    {lang === 'ar' ? 'تعديل الصفحة الرئيسية' : 'Edit Homepage'}
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-[#272930] bg-[#141518] p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  <h3 className="text-base font-bold">
                    {chartMetric === 'count'
                      ? lang === 'ar'
                        ? 'توزيع المحتوى حسب الأقسام'
                        : 'Content Distribution by Section'
                      : lang === 'ar'
                        ? 'المشاهدات حسب الأقسام'
                        : 'Views by Section'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="group"
                      aria-label={lang === 'ar' ? 'مقياس الرسم البياني' : 'Chart metric'}
                      className="inline-flex items-center rounded-lg border border-[#272930] bg-[#0B0C0E] p-0.5"
                    >
                      <button
                        type="button"
                        aria-pressed={chartMetric === 'count'}
                        onClick={() => setChartMetric('count')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                          chartMetric === 'count'
                            ? 'bg-[#E89B2D] text-[#0B0C0E]'
                            : 'text-[#A19E95] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {lang === 'ar' ? 'العناصر' : 'Items'}
                      </button>
                      <button
                        type="button"
                        aria-pressed={chartMetric === 'views'}
                        onClick={() => setChartMetric('views')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                          chartMetric === 'views'
                            ? 'bg-[#E89B2D] text-[#0B0C0E]'
                            : 'text-[#A19E95] hover:text-[#F4F1EA]'
                        }`}
                      >
                        {lang === 'ar' ? 'المشاهدات' : 'Views'}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={loadingAdmin || busy}
                      onClick={() => void syncAfterMutation()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingAdmin ? 'animate-spin' : ''}`} />
                      {t.refreshSyncBtn}
                    </button>
                  </div>
                </div>

                <div className="h-72 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.chartData}>
                      <CartesianGrid stroke="#272930" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" stroke="#A19E95" fontSize={12} tickLine={false} />
                      <YAxis
                        stroke="#A19E95"
                        fontSize={12}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip
                        formatter={(value, _name, item) => {
                          const num = Number(value ?? 0).toLocaleString();
                          const payload = item?.payload as
                            | { customCount?: number; catalogCount?: number }
                            | undefined;
                          if (chartMetric === 'count' && payload?.catalogCount) {
                            const detail =
                              lang === 'ar'
                                ? `${num} (${(payload.customCount || 0).toLocaleString()} مخصص + ${payload.catalogCount.toLocaleString()} مكتبة)`
                                : `${num} (${(payload.customCount || 0).toLocaleString()} custom + ${payload.catalogCount.toLocaleString()} catalog)`;
                            return [detail, lang === 'ar' ? 'العناصر' : 'Items'];
                          }
                          const label =
                            chartMetric === 'count'
                              ? lang === 'ar'
                                ? 'العناصر'
                                : 'Items'
                              : lang === 'ar'
                                ? 'المشاهدات'
                                : 'Views';
                          return [num, label];
                        }}
                        contentStyle={{
                          backgroundColor: '#141518',
                          borderColor: '#272930',
                          borderRadius: '8px',
                          color: '#F4F1EA',
                        }}
                      />
                      <Bar dataKey={chartMetric} fill="#E89B2D" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* TAB: SECTIONS */}
          {tab === 'sections' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[#A19E95]">
                  {lang === 'ar'
                    ? 'أنشئ وعدّل ورتّب وأخفِ أو احذف أقسام الموقع الرئيسية بحرية كاملة.'
                    : 'Create, edit, reorder, toggle visibility, or delete portal sections.'}
                </p>
                {!isAdmin && (
                  <span className="text-xs text-[#E89B2D]">
                    {lang === 'ar' ? 'التعديل متاح للمدير فقط' : 'Admin role required to edit'}
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-[#272930] bg-[#141518] overflow-x-auto">
                <table className="w-full text-sm text-start">
                  <thead className="border-b border-[#272930] text-xs text-[#A19E95]">
                    <tr>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'الترتيب' : 'Order'}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'القسم' : 'Section'}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">ID</th>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'النوع' : 'Storage'}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'العناصر' : 'Items'}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'الظهور' : 'Visibility'}
                      </th>
                      <th className="py-3 px-4 text-end font-medium">
                        {lang === 'ar' ? 'إجراءات' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#272930]">
                    {adminSections.map((sec) => {
                      const customCount = adminItems.filter((i) => i.category === sec.id).length;
                      const catalogCount = sec.id === 'objects' ? objectsTotal : 0;
                      const totalSecCount = customCount + catalogCount;
                      return (
                        <tr key={sec.id} className="hover:bg-[#1B1D21]/60 transition-colors">
                          <td className="py-3 px-4 tabular-nums text-[#A19E95]">{sec.sortOrder}</td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#F4F1EA]">
                              {getText(lang, sec.labelAr, sec.labelEn)}
                            </p>
                            <p className="text-xs text-[#A19E95] line-clamp-1">
                              {lang === 'ar' ? sec.labelEn : sec.labelAr}
                              {lang === 'ar' && sec.shortAr && sec.shortAr !== sec.labelAr
                                ? ` · المختصر: ${sec.shortAr}`
                                : ''}
                              {lang === 'en' && sec.shortEn && sec.shortEn !== sec.labelEn
                                ? ` · Short: ${sec.shortEn}`
                                : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#A19E95]" dir="ltr">
                            {sec.id}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#A19E95] whitespace-nowrap">
                            {getText(
                              lang,
                              getTemplatePreset(sec.itemTemplate).labelAr,
                              getTemplatePreset(sec.itemTemplate).labelEn,
                            )}
                            {sec.searchBoost > 0 && ` · +${sec.searchBoost}`}
                          </td>
                          <td className="py-3 px-4 tabular-nums text-[#F4F1EA]">
                            <p>{totalSecCount.toLocaleString()}</p>
                            {catalogCount > 0 && (
                              <p className="text-[11px] text-[#A19E95] whitespace-nowrap">
                                {customCount > 0
                                  ? lang === 'ar'
                                    ? `${customCount.toLocaleString()} مخصص + ${catalogCount.toLocaleString()} مكتبة`
                                    : `${customCount.toLocaleString()} custom + ${catalogCount.toLocaleString()} catalog`
                                  : lang === 'ar'
                                    ? 'مكتبة مدمجة'
                                    : 'Built-in catalog'}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                disabled={!isAdmin || busy || !discordUser}
                                onClick={() =>
                                  void handleQuickToggleSection(sec, {
                                    isVisible: !sec.isVisible,
                                  })
                                }
                                className={`inline-flex items-center gap-1 ${
                                  sec.isVisible ? 'text-[#3B8A57]' : 'text-[#A19E95]'
                                }`}
                              >
                                {sec.isVisible ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                                {sec.isVisible
                                  ? lang === 'ar'
                                    ? 'ظاهر'
                                    : 'Visible'
                                  : lang === 'ar'
                                    ? 'مخفي'
                                    : 'Hidden'}
                              </button>
                              <span className="text-[#272930]">·</span>
                              <button
                                type="button"
                                disabled={!isAdmin || busy || !discordUser}
                                onClick={() =>
                                  void handleQuickToggleSection(sec, {
                                    showInNav: !sec.showInNav,
                                  })
                                }
                                className={
                                  sec.showInNav ? 'text-[#E89B2D]' : 'text-[#A19E95]'
                                }
                              >
                                {sec.showInNav
                                  ? lang === 'ar'
                                    ? 'بالقائمة'
                                    : 'In Nav'
                                  : lang === 'ar'
                                    ? 'خارج القائمة'
                                    : 'No Nav'}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-end whitespace-nowrap">
                            {isAdmin && discordUser && (
                              <div className="inline-flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSectionForm({
                                      existingId: sec.id,
                                      id: sec.id,
                                      labelAr: sec.labelAr,
                                      labelEn: sec.labelEn,
                                      shortAr: sec.shortAr,
                                      shortEn: sec.shortEn,
                                      descAr: sec.descAr,
                                      descEn: sec.descEn,
                                      storageType: sec.storageType,
                                      storageLabelAr: sec.storageLabelAr,
                                      storageLabelEn: sec.storageLabelEn,
                                      itemTemplate: sec.itemTemplate || 'file_download',
                                      formFields: resolveSectionFormFields(sec),
                                      searchBoost: sec.searchBoost,
                                      sortOrder: sec.sortOrder,
                                      showInNav: sec.showInNav,
                                      isVisible: sec.isVisible,
                                      shortArTouched: false,
                                      shortEnTouched: false,
                                    })
                                  }
                                  aria-label={t.edit}
                                  className="text-[#A19E95] hover:text-[#F4F1EA]"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || adminSections.length <= 1}
                                  onClick={() => {
                                    const other = adminSections.find((s) => s.id !== sec.id);
                                    setReassignTargetId(other?.id || '');
                                    setDeleteSectionTarget(sec);
                                  }}
                                  aria-label={t.delete}
                                  className="text-[#A19E95] hover:text-[#DC4C46] disabled:opacity-30"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: SITE CONTENT */}
          {tab === 'siteContent' && (
            <form onSubmit={handleSaveSiteContent} className="space-y-6">
              {!isAdmin && (
                <p className="text-xs text-[#E89B2D]">
                  {lang === 'ar'
                    ? 'تعديل نصوص وصور الصفحة الرئيسية متاح لحسابات المدير (Admin) فقط.'
                    : 'Editing homepage content is restricted to Admin accounts.'}
                </p>
              )}

              {/* Brand & Hero */}
              <div className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-4">
                <h3 className="text-base font-bold">
                  {lang === 'ar' ? 'الهوية والواجهة الرئيسية (Hero)' : 'Brand & Hero Banner'}
                </h3>
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'اسم الموقع (عربي)' : 'Site Brand (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.brandAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, brandAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'اسم الموقع (إنجليزي)' : 'Site Brand (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.brandEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, brandEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'السطر التعريفي الصغير (عربي)' : 'Hero Kicker (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.heroKickerAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroKickerAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'السطر التعريفي الصغير (إنجليزي)' : 'Hero Kicker (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.heroKickerEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroKickerEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'العنوان الرئيسي (عربي)' : 'Hero Title (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.heroTitleAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroTitleAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'العنوان الرئيسي (إنجليزي)' : 'Hero Title (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.heroTitleEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroTitleEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'الوصف (عربي)' : 'Hero Subtitle (AR)'}</span>
                    <textarea
                      rows={3}
                      disabled={!isAdmin}
                      value={siteContentDraft.heroSubtitleAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroSubtitleAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'الوصف (إنجليزي)' : 'Hero Subtitle (EN)'}</span>
                    <textarea
                      rows={3}
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.heroSubtitleEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroSubtitleEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95] sm:col-span-2">
                    <span>{lang === 'ar' ? 'رابط صورة الخلفية الرئيسية (Hero Image URL)' : 'Hero Background Image URL'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.heroImageUrl}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroImageUrl: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'نص الزر الرئيسي (عربي)' : 'Primary Button (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.heroPrimaryBtnAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroPrimaryBtnAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'نص الزر الرئيسي (إنجليزي)' : 'Primary Button (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.heroPrimaryBtnEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, heroPrimaryBtnEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'نص حقل البحث (عربي)' : 'Search Placeholder (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.heroSearchPlaceholderAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({
                          ...s,
                          heroSearchPlaceholderAr: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'نص حقل البحث (إنجليزي)' : 'Search Placeholder (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.heroSearchPlaceholderEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({
                          ...s,
                          heroSearchPlaceholderEn: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'ملاحظة أولوية البحث (عربي)' : 'Priority Note (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.priorityNoteAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, priorityNoteAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'ملاحظة أولوية البحث (إنجليزي)' : 'Priority Note (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.priorityNoteEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, priorityNoteEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                </div>
              </div>

              {/* Section Headings */}
              <div className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-4">
                <h3 className="text-base font-bold">
                  {lang === 'ar' ? 'عناوين الأقسام والدليل' : 'Directory & Section Headings'}
                </h3>
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان الأقسام (عربي)' : 'Sections Heading (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.sectionsHeadingAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, sectionsHeadingAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان الأقسام (إنجليزي)' : 'Sections Heading (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.sectionsHeadingEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, sectionsHeadingEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'وصف الأقسام (عربي)' : 'Sections Subtitle (AR)'}</span>
                    <textarea
                      rows={2}
                      disabled={!isAdmin}
                      value={siteContentDraft.sectionsSubtitleAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, sectionsSubtitleAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'وصف الأقسام (إنجليزي)' : 'Sections Subtitle (EN)'}</span>
                    <textarea
                      rows={2}
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.sectionsSubtitleEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, sectionsSubtitleEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان الأحدث (عربي)' : 'Latest Heading (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.latestHeadingAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, latestHeadingAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان الأحدث (إنجليزي)' : 'Latest Heading (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.latestHeadingEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, latestHeadingEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان الصفحات المخصصة (عربي)' : 'Custom Pages Heading (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.customPagesHeadingAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, customPagesHeadingAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان الصفحات المخصصة (إنجليزي)' : 'Custom Pages Heading (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.customPagesHeadingEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, customPagesHeadingEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                </div>
              </div>

              {/* Discord Callout & Footer */}
              <div className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-4">
                <h3 className="text-base font-bold">
                  {lang === 'ar' ? 'قسم ديسكورد وتذييل الصفحة (Footer)' : 'Discord Banner & Footer'}
                </h3>
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان قسم ديسكورد (عربي)' : 'Discord Title (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.discordTitleAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, discordTitleAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان قسم ديسكورد (إنجليزي)' : 'Discord Title (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.discordTitleEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, discordTitleEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'وصف قسم ديسكورد (عربي)' : 'Discord Description (AR)'}</span>
                    <textarea
                      rows={2}
                      disabled={!isAdmin}
                      value={siteContentDraft.discordDescAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, discordDescAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'وصف قسم ديسكورد (إنجليزي)' : 'Discord Description (EN)'}</span>
                    <textarea
                      rows={2}
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.discordDescEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, discordDescEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95] sm:col-span-2">
                    <span>{lang === 'ar' ? 'رابط صورة قسم ديسكورد' : 'Discord Banner Image URL'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.discordImageUrl}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, discordImageUrl: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان التذييل (عربي)' : 'Footer Tagline (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.footerTaglineAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, footerTaglineAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'عنوان التذييل (إنجليزي)' : 'Footer Tagline (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.footerTaglineEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, footerTaglineEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'ملاحظة التذييل (عربي)' : 'Footer Note (AR)'}</span>
                    <input
                      disabled={!isAdmin}
                      value={siteContentDraft.footerNoteAr}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, footerNoteAr: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-[#A19E95]">
                    <span>{lang === 'ar' ? 'ملاحظة التذييل (إنجليزي)' : 'Footer Note (EN)'}</span>
                    <input
                      disabled={!isAdmin}
                      dir="ltr"
                      value={siteContentDraft.footerNoteEn}
                      onChange={(e) =>
                        setSiteContentDraft((s) => ({ ...s, footerNoteEn: e.target.value }))
                      }
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                </div>
              </div>

              {isAdmin && discordUser && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-6 py-2.5 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-semibold transition-colors"
                  >
                    {lang === 'ar' ? 'حفظ محتوى الموقع بالكامل' : 'Save All Site Content'}
                  </button>
                </div>
              )}
            </form>
          )}

          {/* TAB: CONTENT */}
          {tab === 'content' && (
            <div className="space-y-4">
              {/* Outside Quick-Add by Section bar */}
              {isEditor && discordUser && (
                <div className="rounded-xl border border-[#272930] bg-[#141518] p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-[#A19E95]">
                    {lang === 'ar'
                      ? 'إضافة سريعة — اختر القسم لفتح نموذج الإضافة المخصص له:'
                      : 'Quick add — pick a section to open its tailored form:'}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {adminSections.map((sec) => {
                      const Icon = getSectionIcon(sec);
                      const active = contentFilter === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => {
                            setShowSectionChooser(false);
                            setItemForm(makeEmptyItemForm(sec.id));
                          }}
                          className={`group flex items-center gap-2 px-3 py-2.5 rounded-xl border text-start transition-all ${
                            active
                              ? 'border-[#E89B2D]/70 bg-[#E89B2D]/10 text-[#F4F1EA]'
                              : 'border-[#272930] bg-[#0B0C0E] hover:border-[#E89B2D] text-[#F4F1EA]'
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[#E89B2D] shrink-0" />
                          <span className="text-xs font-semibold truncate flex-1">
                            {getText(lang, sec.shortAr || sec.labelAr, sec.shortEn || sec.labelEn)}
                          </span>
                          <Plus className="w-3.5 h-3.5 text-[#A19E95] group-hover:text-[#E89B2D] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#141518] border border-[#272930] w-fit max-w-full overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setContentFilter('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      contentFilter === 'all'
                        ? 'bg-[#E89B2D] text-[#0B0C0E]'
                        : 'text-[#A19E95] hover:text-[#F4F1EA]'
                    }`}
                  >
                    {t.filterAll}
                  </button>
                  {adminSections.map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setContentFilter(sec.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        contentFilter === sec.id
                          ? 'bg-[#E89B2D] text-[#0B0C0E]'
                          : 'text-[#A19E95] hover:text-[#F4F1EA]'
                      }`}
                    >
                      {getText(lang, sec.shortAr || sec.labelAr, sec.shortEn || sec.labelEn)}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#141518] border border-[#272930] sm:w-64">
                  <Search className="w-4 h-4 text-[#A19E95] shrink-0" />
                  <input
                    value={contentSearch}
                    onChange={(e) => setContentSearch(e.target.value)}
                    placeholder={lang === 'ar' ? 'بحث داخل المحتوى...' : 'Search items...'}
                    className="w-full bg-transparent text-xs text-[#F4F1EA] placeholder:text-[#A19E95] focus:outline-none"
                  />
                </div>
              </div>

              {(contentFilter !== 'objects' || filteredItems.length > 0) && (
              <div className="rounded-xl border border-[#272930] bg-[#141518] overflow-x-auto">
                {filteredItems.length === 0 ? (
                  <div className="p-10 text-center space-y-4">
                    <p className="text-sm text-[#A19E95]">{t.emptyAdminContent}</p>
                    {isEditor && discordUser && contentFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setItemForm(makeEmptyItemForm(contentFilter))}
                        className="px-4 py-2 rounded-lg bg-[#E89B2D] text-[#0B0C0E] text-xs font-semibold"
                      >
                        {t.addNewItem}
                      </button>
                    )}
                  </div>
                ) : (
                  <table className="w-full text-sm text-start">
                    <thead className="border-b border-[#272930] text-xs text-[#A19E95]">
                      <tr>
                        <th className="py-3 px-4 text-start font-medium">
                          {lang === 'ar' ? 'العنوان' : 'Title'}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {lang === 'ar' ? 'القسم' : 'Section'}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {lang === 'ar' ? 'الأولوية' : 'Priority'}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {lang === 'ar' ? 'الحالة' : 'Status'}
                        </th>
                        <th className="py-3 px-4 text-end font-medium">
                          {lang === 'ar' ? 'إجراءات' : 'Actions'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#272930]">
                      {filteredItems.map((item) => {
                        const meta = resolveSectionMeta(item.category, adminSections);
                        return (
                          <tr key={item.id} className="hover:bg-[#1B1D21]/60 transition-colors">
                            <td className="py-3 px-4 font-medium max-w-xs truncate">
                              {getText(lang, item.titleAr, item.titleEn) ? (
                                <span>{getText(lang, item.titleAr, item.titleEn)}</span>
                              ) : item.commandSyntax ? (
                                <span dir="ltr" className="font-mono text-xs text-[#E89B2D]">
                                  {item.commandSyntax.split('\n')[0].slice(0, 48)}
                                </span>
                              ) : getText(lang, item.summaryAr, item.summaryEn) ? (
                                <span className="text-[#F4F1EA]">
                                  {getText(lang, item.summaryAr, item.summaryEn)}
                                </span>
                              ) : (
                                <span className="text-[#A19E95]">
                                  {getText(lang, meta.shortAr, meta.shortEn)}
                                </span>
                              )}
                              {item.itemCodeId && (
                                <span
                                  dir="ltr"
                                  className="ms-2 font-mono text-xs text-[#E89B2D] tabular-nums"
                                >
                                  #{item.itemCodeId}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-[#A19E95] whitespace-nowrap">
                              {getText(lang, meta.shortAr, meta.shortEn)}
                              {' · '}
                              {SUBTYPE_LABELS[item.subType]?.[lang] || item.subType}
                            </td>
                            <td className="py-3 px-4 tabular-nums text-[#A19E95]">
                              {item.searchPriority}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={item.isPublished ? 'text-[#3B8A57]' : 'text-[#A19E95]'}
                              >
                                {item.isPublished ? t.published : t.draft}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-3">
                                {canPersist && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleTogglePublish(item)}
                                    className="text-xs text-[#E89B2D] hover:underline"
                                  >
                                    {item.isPublished ? t.unpublish : t.publish}
                                  </button>
                                )}
                                {isEditor && discordUser && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleDuplicateItem(item)}
                                      aria-label={lang === 'ar' ? 'نسخ' : 'Duplicate'}
                                      title={lang === 'ar' ? 'إنشاء نسخة' : 'Duplicate'}
                                      className="text-[#A19E95] hover:text-[#F4F1EA]"
                                    >
                                      <Copy className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setItemForm({
                                          existingId: item.id,
                                          category: item.category,
                                          subType: item.subType,
                                          titleAr: item.titleAr,
                                          titleEn: item.titleEn,
                                          summaryAr: item.summaryAr,
                                          summaryEn: item.summaryEn,
                                          contentText: item.contentText,
                                          commandSyntax: item.commandSyntax,
                                          shortcutsInput: (item.shortcuts || []).join(', '),
                                          codeSnippet: item.codeSnippet || '',
                                          itemCodeId: item.itemCodeId || '',
                                          externalUrl: item.externalUrl,
                                          sourcePageUrl: item.sourcePageUrl || '',
                                          previewImageUrl: item.previewImageUrl,
                                          tagsInput: item.tags.join(', '),
                                          searchPriority: item.searchPriority,
                                          isPublished: item.isPublished,
                                        });
                                      }}
                                      aria-label={t.edit}
                                      className="text-[#A19E95] hover:text-[#F4F1EA]"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        setConfirmDelete({
                                          kind: 'item',
                                          id: item.id,
                                          label:
                                            getText(lang, item.titleAr, item.titleEn) ||
                                            item.commandSyntax?.split('\n')[0].slice(0, 64) ||
                                            getText(lang, item.summaryAr, item.summaryEn) ||
                                            (item.itemCodeId
                                              ? `#${item.itemCodeId}`
                                              : getText(lang, meta.shortAr, meta.shortEn)),
                                        })
                                      }
                                      aria-label={t.delete}
                                      className="text-[#A19E95] hover:text-[#DC4C46]"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              )}

              {contentFilter === 'all' && catalogSearchMatchCount > 0 && (
                <div className="rounded-xl border border-[#272930] bg-[#141518] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <p className="text-[#A19E95]">
                    {lang === 'ar' ? (
                      <>
                        تم العثور على{' '}
                        <span className="font-bold text-[#F4F1EA] tabular-nums">
                          {catalogSearchMatchCount.toLocaleString()}
                        </span>{' '}
                        مطابقة في مكتبة الأبجكتات المدمجة.
                      </>
                    ) : (
                      <>
                        Found{' '}
                        <span className="font-bold text-[#F4F1EA] tabular-nums">
                          {catalogSearchMatchCount.toLocaleString()}
                        </span>{' '}
                        matches in the built-in Objects catalog.
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setContentFilter('objects')}
                    className="text-[#E89B2D] hover:underline font-semibold whitespace-nowrap"
                  >
                    {lang === 'ar' ? 'عرض نتائج الأبجكتات' : 'View Objects results'}
                  </button>
                </div>
              )}

              {contentFilter === 'objects' && (
                <div className="rounded-xl border border-[#272930] bg-[#141518] overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-[#272930] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#F4F1EA]">
                        {lang === 'ar'
                          ? 'مكتبة الأبجكتات المدمجة (مرتبطة بالموقع)'
                          : 'Built-in Objects Catalog (Synced with Site)'}
                      </h3>
                      <p className="text-xs text-[#A19E95] mt-0.5 tabular-nums">
                        {lang === 'ar'
                          ? `${(catalogData?.filteredTotal ?? objectsTotal).toLocaleString()} من أصل ${objectsTotal.toLocaleString()} مجسم · للقراءة فقط (يُعرض تلقائياً للزوار)`
                          : `${(catalogData?.filteredTotal ?? objectsTotal).toLocaleString()} of ${objectsTotal.toLocaleString()} objects · Read-only (live on site)`}
                      </p>
                    </div>
                    {(objectsSummary?.categories?.length || 0) > 0 && (
                      <select
                        value={catalogCategory}
                        onChange={(e) => setCatalogCategory(e.target.value)}
                        aria-label={lang === 'ar' ? 'تصفية تصنيف الأبجكتات' : 'Filter object category'}
                        className="rounded-lg bg-[#0B0C0E] border border-[#272930] focus:border-[#E89B2D] focus:outline-none px-3 py-2 text-xs text-[#F4F1EA]"
                      >
                        <option value="all">
                          {lang === 'ar'
                            ? `كل التصنيفات (${objectsTotal.toLocaleString()})`
                            : `All Categories (${objectsTotal.toLocaleString()})`}
                        </option>
                        {objectsSummary?.categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {lang === 'ar' ? cat.labelAr : cat.labelEn} ({cat.count.toLocaleString()})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {catalogLoading && !catalogData ? (
                    <div className="divide-y divide-[#272930] animate-pulse" aria-busy="true">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="px-4 py-3 flex items-center gap-4">
                          <div className="w-12 h-9 rounded bg-[#1B1D21] shrink-0" />
                          <div className="h-4 w-48 rounded bg-[#1B1D21]" />
                          <div className="h-4 w-16 rounded bg-[#1B1D21] ms-auto" />
                        </div>
                      ))}
                    </div>
                  ) : !catalogData || catalogData.items.length === 0 ? (
                    <div className="p-10 text-center space-y-3">
                      <p className="text-sm text-[#A19E95]">
                        {lang === 'ar'
                          ? 'لا توجد أبجكتات مطابقة لبحثك.'
                          : 'No matching catalog objects found.'}
                      </p>
                      {(contentSearch.trim() || catalogCategory !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setContentSearch('');
                            setCatalogCategory('all');
                          }}
                          className="px-4 py-2 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-xs font-medium text-[#F4F1EA]"
                        >
                          {lang === 'ar' ? 'إعادة ضبط الفلتر' : 'Reset Filter'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className={`overflow-x-auto transition-opacity ${catalogLoading ? 'opacity-60' : 'opacity-100'}`}>
                        <table className="w-full text-sm text-start">
                          <thead className="border-b border-[#272930] text-xs text-[#A19E95]">
                            <tr>
                              <th className="py-3 px-4 text-start font-medium">
                                {lang === 'ar' ? 'المجسم' : 'Object'}
                              </th>
                              <th className="py-3 px-4 text-start font-medium">ID</th>
                              <th className="py-3 px-4 text-start font-medium hidden sm:table-cell">
                                {lang === 'ar' ? 'التصنيف' : 'Category'}
                              </th>
                              <th className="py-3 px-4 text-end font-medium">
                                {lang === 'ar' ? 'المصدر' : 'Source'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#272930]">
                            {catalogData.items.map((obj) => (
                              <tr key={obj.id} className="hover:bg-[#1B1D21]/60 transition-colors">
                                <td className="py-2.5 px-4">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-12 h-9 rounded-md border border-[#272930] bg-[#0B0C0E] overflow-hidden shrink-0">
                                      <ResilientImage
                                        src={obj.previewImageUrl}
                                        alt={obj.titleEn || obj.titleAr}
                                        className="w-full h-full object-contain p-0.5"
                                      />
                                    </div>
                                    <span className="font-medium text-[#F4F1EA] truncate max-w-xs" dir="ltr">
                                      {obj.titleEn || obj.titleAr}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 font-mono text-xs text-[#E89B2D] tabular-nums whitespace-nowrap" dir="ltr">
                                  #{obj.itemCodeId}
                                </td>
                                <td className="py-2.5 px-4 text-xs text-[#A19E95] whitespace-nowrap hidden sm:table-cell">
                                  {lang === 'ar' ? obj.shortcuts?.[0] : obj.shortcuts?.[1] || obj.shortcuts?.[0]}
                                </td>
                                <td className="py-2.5 px-4 text-end whitespace-nowrap">
                                  {obj.externalUrl && isValidSafeUrl(obj.externalUrl) ? (
                                    <a
                                      href={obj.externalUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-xs text-[#A19E95] hover:text-[#E89B2D] transition-colors"
                                    >
                                      <span>{lang === 'ar' ? 'فتح' : 'Open'}</span>
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  ) : (
                                    <span className="text-xs text-[#A19E95]">—</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {catalogData.totalPages > 1 && (
                        <div className="px-4 py-3 border-t border-[#272930] flex flex-wrap items-center justify-between gap-3 text-xs">
                          <span className="text-[#A19E95] tabular-nums">
                            {lang === 'ar'
                              ? `صفحة ${catalogData.page.toLocaleString()} من ${catalogData.totalPages.toLocaleString()}`
                              : `Page ${catalogData.page.toLocaleString()} of ${catalogData.totalPages.toLocaleString()}`}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={catalogPage <= 1 || catalogLoading}
                              onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                              className="px-3 py-1.5 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-[#F4F1EA] disabled:opacity-40 transition-colors"
                            >
                              {lang === 'ar' ? 'السابق' : 'Previous'}
                            </button>
                            <button
                              type="button"
                              disabled={catalogPage >= catalogData.totalPages || catalogLoading}
                              onClick={() => setCatalogPage((p) => Math.min(catalogData.totalPages, p + 1))}
                              className="px-3 py-1.5 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-[#F4F1EA] disabled:opacity-40 transition-colors"
                            >
                              {lang === 'ar' ? 'التالي' : 'Next'}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB: CUSTOM PAGES */}
          {tab === 'pages' && (
            <div className="rounded-xl border border-[#272930] bg-[#141518] overflow-x-auto">
              {adminPages.length === 0 ? (
                <div className="p-10 text-center space-y-4">
                  <p className="text-sm text-[#A19E95]">{t.emptyAdminPages}</p>
                  {isEditor && discordUser && (
                    <button
                      type="button"
                      onClick={() => setPageForm({ ...EMPTY_PAGE_FORM })}
                      className="px-4 py-2 rounded-lg bg-[#E89B2D] text-[#0B0C0E] text-xs font-semibold"
                    >
                      {t.addNewPage}
                    </button>
                  )}
                </div>
              ) : (
                <table className="w-full text-sm text-start">
                  <thead className="border-b border-[#272930] text-xs text-[#A19E95]">
                    <tr>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'العنوان' : 'Title'}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">Slug</th>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'القائمة' : 'Navigation'}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">
                        {lang === 'ar' ? 'الحالة' : 'Status'}
                      </th>
                      <th className="py-3 px-4 text-end font-medium">
                        {lang === 'ar' ? 'إجراءات' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#272930]">
                    {adminPages.map((pg) => (
                      <tr key={pg.id} className="hover:bg-[#1B1D21]/60 transition-colors">
                        <td className="py-3 px-4 font-medium">
                          {getText(lang, pg.titleAr, pg.titleEn)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#A19E95]" dir="ltr">
                          /{pg.slug}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#A19E95]">
                          {pg.showInNav
                            ? lang === 'ar'
                              ? 'ظاهرة بالقائمة'
                              : 'In Nav'
                            : lang === 'ar'
                              ? 'صفحة فرعية'
                              : 'Hidden from Nav'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={pg.isPublished ? 'text-[#3B8A57]' : 'text-[#A19E95]'}>
                            {pg.isPublished ? t.published : t.draft}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            {canPersist && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleTogglePagePublish(pg)}
                                className="text-xs text-[#E89B2D] hover:underline"
                              >
                                {pg.isPublished ? t.unpublish : t.publish}
                              </button>
                            )}
                            {isEditor && discordUser && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPageForm({
                                    existingId: pg.id,
                                    slug: pg.slug,
                                    titleAr: pg.titleAr,
                                    titleEn: pg.titleEn,
                                    bodyAr: pg.bodyAr,
                                    bodyEn: pg.bodyEn,
                                    coverImageUrl: pg.coverImageUrl,
                                    isPublished: pg.isPublished,
                                    showInNav: pg.showInNav,
                                  })
                                }
                                aria-label={t.edit}
                                className="text-[#A19E95] hover:text-[#F4F1EA]"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {isAdmin && discordUser && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: 'page',
                                    id: pg.id,
                                    label: getText(lang, pg.titleAr, pg.titleEn),
                                  })
                                }
                                aria-label={t.delete}
                                className="text-[#A19E95] hover:text-[#DC4C46]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* TAB: USERS & ROLES */}
          {tab === 'users' && (
            <div className="space-y-6">
              {!isAdmin || !discordUser ? (
                <div className="rounded-xl border border-[#272930] bg-[#141518] p-8 text-sm text-[#A19E95]">
                  {lang === 'ar'
                    ? 'إدارة المستخدمين والصلاحيات متاحة لحسابات المدير (Admin) المربوطة بـ Discord فقط.'
                    : 'User and role management is restricted to Discord Admin accounts.'}
                </div>
              ) : (
                <>
                  <form
                    onSubmit={handlePreauthorizeUser}
                    className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-sm font-bold">
                      <UserPlus className="w-4 h-4 text-[#E89B2D]" />
                      <span>
                        {lang === 'ar'
                          ? 'إضافة وتخويل مستخدم مسبقاً عبر معرّف Discord ID'
                          : 'Pre-Authorize Discord User ID'}
                      </span>
                    </div>
                    <div className="grid sm:grid-cols-4 gap-3">
                      <input
                        required
                        dir="ltr"
                        placeholder="Discord User ID"
                        value={newUserForm.discordId}
                        onChange={(e) =>
                          setNewUserForm((f) => ({ ...f, discordId: e.target.value }))
                        }
                        className="rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                      />
                      <input
                        placeholder={lang === 'ar' ? 'الاسم المعروض (اختياري)' : 'Display Name'}
                        value={newUserForm.displayName}
                        onChange={(e) =>
                          setNewUserForm((f) => ({ ...f, displayName: e.target.value }))
                        }
                        className="rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                      <select
                        value={newUserForm.role}
                        onChange={(e) =>
                          setNewUserForm((f) => ({ ...f, role: e.target.value as AppRole }))
                        }
                        className="rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                      >
                        {(['admin', 'editor', 'moderator', 'member'] as AppRole[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r][lang]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-semibold px-4 py-2 transition-colors whitespace-nowrap"
                      >
                        {lang === 'ar' ? 'إضافة / تحديث' : 'Add / Update'}
                      </button>
                    </div>
                  </form>

                  <div className="rounded-xl border border-[#272930] bg-[#141518] overflow-x-auto">
                    {teamUsers.length === 0 ? (
                      <div className="p-8 text-sm text-[#A19E95]">
                        {lang === 'ar'
                          ? 'سيظهر الأعضاء هنا تلقائياً عند تسجيل دخولهم عبر Discord أو إضافتهم بالأعلى.'
                          : 'Discord users will appear here after signing in or being pre-authorized above.'}
                      </div>
                    ) : (
                      <table className="w-full text-sm text-start">
                        <thead className="border-b border-[#272930] text-xs text-[#A19E95]">
                          <tr>
                            <th className="py-3 px-4 text-start font-medium">
                              {lang === 'ar' ? 'المستخدم' : 'User'}
                            </th>
                            <th className="py-3 px-4 text-start font-medium">Discord ID</th>
                            <th className="py-3 px-4 text-start font-medium">
                              {lang === 'ar' ? 'الصلاحية' : 'Role'}
                            </th>
                            <th className="py-3 px-4 text-start font-medium">
                              {lang === 'ar' ? 'الحالة' : 'Status'}
                            </th>
                            <th className="py-3 px-4 text-end font-medium">
                              {lang === 'ar' ? 'حذف' : 'Remove'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#272930]">
                          {teamUsers.map((u) => {
                            const isSelf = u.discordId === discordUser.id;
                            return (
                              <tr key={u.uid}>
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-2.5">
                                    {u.avatarUrl ? (
                                      <img
                                        src={u.avatarUrl}
                                        alt={u.displayName}
                                        referrerPolicy="no-referrer"
                                        className="w-8 h-8 rounded-full object-cover shrink-0"
                                      />
                                    ) : (
                                      <div className="w-8 h-8 rounded-full bg-[#272930] flex items-center justify-center text-xs font-bold text-[#E89B2D] shrink-0">
                                        {u.displayName.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <div>
                                      <p className="font-medium">{u.displayName}</p>
                                      <p className="text-xs text-[#A19E95] font-mono" dir="ltr">
                                        @{u.discordUsername}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-xs text-[#A19E95] font-mono" dir="ltr">
                                  {u.discordId}
                                </td>
                                <td className="py-3 px-4">
                                  <select
                                    value={u.role}
                                    disabled={busy}
                                    onChange={(e) =>
                                      void handleRoleUpdate(
                                        u,
                                        e.target.value as AppRole,
                                        u.isActive,
                                      )
                                    }
                                    className="bg-[#0B0C0E] border border-[#272930] rounded-lg px-2.5 py-1.5 text-xs text-[#F4F1EA]"
                                  >
                                    {(['admin', 'editor', 'moderator', 'member'] as AppRole[]).map(
                                      (r) => (
                                        <option key={r} value={r}>
                                          {ROLE_LABELS[r][lang]}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                </td>
                                <td className="py-3 px-4">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRoleUpdate(u, u.role, !u.isActive)}
                                    className={`text-xs font-medium ${
                                      u.isActive ? 'text-[#3B8A57]' : 'text-[#DC4C46]'
                                    }`}
                                  >
                                    {u.isActive ? t.active : t.disabled}
                                  </button>
                                </td>
                                <td className="py-3 px-4 text-end">
                                  <button
                                    type="button"
                                    disabled={busy || isSelf}
                                    onClick={() =>
                                      setConfirmDelete({
                                        kind: 'user',
                                        id: u.uid,
                                        label: `${u.displayName} (@${u.discordUsername})`,
                                      })
                                    }
                                    aria-label={t.delete}
                                    className="text-[#A19E95] hover:text-[#DC4C46] disabled:opacity-25"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB: DISCORD SETUP */}
          {tab === 'discord' && (
            <div className="space-y-6">
              {discordUser && (
                <div className="rounded-xl border border-[#272930] bg-[#141518] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="text-xs text-[#A19E95]">
                    <span className="text-[#F4F1EA] font-semibold">
                      {discordUser.globalName}
                    </span>
                    {' · '}
                    <span className="font-mono" dir="ltr">@{discordUser.username}</span>
                    {' · '}
                    {ROLE_LABELS[discordUser.mappedRole][lang]}
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDiscordRefreshRoles()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#272930] text-xs hover:border-[#E89B2D] transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t.refreshRoles}
                  </button>
                </div>
              )}

              {isAdmin && discordUser && (
                <form
                  id="discord-editable-ids-form"
                  onSubmit={handleSaveDiscordSettings}
                  className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-5 scroll-mt-24"
                >
                  <div className="space-y-1">
                    <h3 className="text-base font-bold">
                      {lang === 'ar'
                        ? 'إعدادات السيرفر ومعرّفات ربط الرتب (للمدير فقط)'
                        : 'Server & Role Mapping Settings (Admin only)'}
                    </h3>
                    <p className="text-xs text-[#A19E95]">
                      {lang === 'ar'
                        ? 'تُستخدم معرّفات الرتب والسيرفر الرقمية (15–25 رقم) مباشرة لمزامنة الأدوار وجلب حالة السيرفر دون الحاجة لإعادة التشغيل.'
                        : 'Numeric Discord IDs (15–25 digits) are applied immediately for role sync and live server status.'}
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="space-y-1.5 text-xs text-[#A19E95]">
                      <span>{lang === 'ar' ? 'اسم السيرفر (عربي)' : 'Server Name (AR)'}</span>
                      <input
                        value={discordSettingsDraft.serverNameAr}
                        onChange={(e) =>
                          setDiscordSettingsDraft((s) => ({ ...s, serverNameAr: e.target.value }))
                        }
                        className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </label>
                    <label className="space-y-1.5 text-xs text-[#A19E95]">
                      <span>{lang === 'ar' ? 'اسم السيرفر (إنجليزي)' : 'Server Name (EN)'}</span>
                      <input
                        value={discordSettingsDraft.serverNameEn}
                        onChange={(e) =>
                          setDiscordSettingsDraft((s) => ({ ...s, serverNameEn: e.target.value }))
                        }
                        className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                        dir="ltr"
                      />
                    </label>
                    <label className="space-y-1.5 text-xs text-[#A19E95]">
                      <span>
                        {lang === 'ar' ? 'رابط الدعوة (https://)' : 'Invite URL (https://)'}
                      </span>
                      <input
                        value={discordSettingsDraft.guildInviteUrl}
                        onChange={(e) =>
                          setDiscordSettingsDraft((s) => ({
                            ...s,
                            guildInviteUrl: e.target.value,
                          }))
                        }
                        placeholder="https://discord.gg/..."
                        dir="ltr"
                        className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                      />
                    </label>
                    <label className="space-y-1.5 text-xs text-[#A19E95]">
                      <span>{lang === 'ar' ? 'معرّف السيرفر (Guild ID)' : 'Guild ID'}</span>
                      <input
                        value={discordSettingsDraft.guildId}
                        onChange={(e) =>
                          setDiscordSettingsDraft((s) => ({ ...s, guildId: e.target.value }))
                        }
                        placeholder="123456789012345678"
                        dir="ltr"
                        className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                      />
                    </label>
                  </div>

                  <div className="pt-4 border-t border-[#272930] space-y-3">
                    <h4 className="text-xs font-bold text-[#F4F1EA]">
                      {lang === 'ar' ? 'معرّفات ومسميات رتب Discord' : 'Discord Role IDs & Labels'}
                    </h4>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <label className="space-y-1.5 text-xs text-[#A19E95]">
                        <span>{lang === 'ar' ? 'معرّف رتبة المدير (Admin Role ID)' : 'Admin Role ID'}</span>
                        <input
                          value={discordSettingsDraft.adminRoleId}
                          onChange={(e) =>
                            setDiscordSettingsDraft((s) => ({ ...s, adminRoleId: e.target.value }))
                          }
                          placeholder="123456789012345678"
                          dir="ltr"
                          className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                        />
                      </label>
                      <label className="space-y-1.5 text-xs text-[#A19E95]">
                        <span>{lang === 'ar' ? 'مسمى رتبة المدير' : 'Admin Role Label'}</span>
                        <input
                          value={discordSettingsDraft.adminRoleLabel}
                          onChange={(e) =>
                            setDiscordSettingsDraft((s) => ({
                              ...s,
                              adminRoleLabel: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                        />
                      </label>

                      <label className="space-y-1.5 text-xs text-[#A19E95]">
                        <span>{lang === 'ar' ? 'معرّف رتبة المحرر (Editor Role ID)' : 'Editor Role ID'}</span>
                        <input
                          value={discordSettingsDraft.editorRoleId}
                          onChange={(e) =>
                            setDiscordSettingsDraft((s) => ({
                              ...s,
                              editorRoleId: e.target.value,
                            }))
                          }
                          placeholder="123456789012345678"
                          dir="ltr"
                          className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                        />
                      </label>
                      <label className="space-y-1.5 text-xs text-[#A19E95]">
                        <span>{lang === 'ar' ? 'مسمى رتبة المحرر' : 'Editor Role Label'}</span>
                        <input
                          value={discordSettingsDraft.editorRoleLabel}
                          onChange={(e) =>
                            setDiscordSettingsDraft((s) => ({
                              ...s,
                              editorRoleLabel: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                        />
                      </label>

                      <label className="space-y-1.5 text-xs text-[#A19E95]">
                        <span>{lang === 'ar' ? 'معرّف رتبة المشرف (Mod Role ID)' : 'Moderator Role ID'}</span>
                        <input
                          value={discordSettingsDraft.modRoleId}
                          onChange={(e) =>
                            setDiscordSettingsDraft((s) => ({ ...s, modRoleId: e.target.value }))
                          }
                          placeholder="123456789012345678"
                          dir="ltr"
                          className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                        />
                      </label>
                      <label className="space-y-1.5 text-xs text-[#A19E95]">
                        <span>{lang === 'ar' ? 'مسمى رتبة المشرف' : 'Moderator Role Label'}</span>
                        <input
                          value={discordSettingsDraft.modRoleLabel}
                          onChange={(e) =>
                            setDiscordSettingsDraft((s) => ({
                              ...s,
                              modRoleLabel: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-5 py-2.5 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-semibold transition-colors"
                    >
                      {t.save}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
            </>
          )}
        </div>
      </main>

      {/* Section Editor Modal */}
      {sectionForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setSectionForm(null)}
        >
          <form
            onSubmit={handleSaveSection}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto scroll-thin scroll-momentum rounded-2xl border border-[#272930] bg-[#141518] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#272930] pb-4">
              <h3 className="text-lg font-bold">
                {sectionForm.existingId
                  ? lang === 'ar'
                    ? 'تعديل القسم'
                    : 'Edit Section'
                  : lang === 'ar'
                    ? 'إنشاء قسم جديد'
                    : 'Create Section'}
              </h3>
              <button
                type="button"
                onClick={() => setSectionForm(null)}
                className="p-1.5 text-[#A19E95] hover:text-[#F4F1EA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Template Preset Picker */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#F4F1EA]">
                {lang === 'ar'
                  ? 'نوع القسم (يحدد الحقول المختصرة عند الإضافة)'
                  : 'Section Template (controls Add Item fields)'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {SECTION_TEMPLATE_PRESETS.map((preset) => {
                  const active = sectionForm.itemTemplate === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setSectionForm((f) =>
                          f
                            ? {
                                ...f,
                                itemTemplate: preset.id,
                                storageType: preset.storageType,
                                storageLabelAr: preset.storageLabelAr,
                                storageLabelEn: preset.storageLabelEn,
                                formFields: [...preset.fields],
                                searchBoost:
                                  f.existingId && preset.id === 'custom'
                                    ? f.searchBoost
                                    : preset.searchBoost,
                              }
                            : f,
                        )
                      }
                      className={`text-start p-3 rounded-xl border transition-colors ${
                        active
                          ? 'border-[#E89B2D] bg-[#E89B2D]/12 text-[#F4F1EA]'
                          : 'border-[#272930] bg-[#0B0C0E] text-[#A19E95] hover:border-[#E89B2D]/50'
                      }`}
                    >
                      <p className="text-xs font-bold text-[#F4F1EA]">
                        {getText(lang, preset.labelAr, preset.labelEn)}
                      </p>
                      <p className="text-[11px] text-[#A19E95] mt-1">
                        {getText(lang, preset.hintAr, preset.hintEn)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fine-tune Visible Form Fields */}
            <div className="rounded-xl border border-[#272930] bg-[#0B0C0E] p-4 space-y-2.5">
              <p className="text-xs font-medium text-[#A19E95]">
                {lang === 'ar'
                  ? 'الحقول التي تظهر عند إضافة عنصر داخل هذا القسم:'
                  : 'Fields shown when adding items to this section:'}
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                {ALL_SECTION_FIELDS.map((fieldKey) => {
                  const checked = sectionForm.formFields.includes(fieldKey);
                  return (
                    <label
                      key={fieldKey}
                      className="inline-flex items-center gap-2 text-[#F4F1EA] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSectionForm((f) => {
                            if (!f) return f;
                            const next = e.target.checked
                              ? Array.from(new Set([...f.formFields, fieldKey]))
                              : f.formFields.filter((k) => k !== fieldKey);
                            return { ...f, formFields: next };
                          })
                        }
                        className="accent-[#E89B2D]"
                      />
                      <span>
                        {getText(
                          lang,
                          SECTION_FIELD_META[fieldKey].labelAr,
                          SECTION_FIELD_META[fieldKey].labelEn,
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {!sectionForm.existingId && (
                <label className="space-y-1 text-xs text-[#A19E95] sm:col-span-2">
                  <span>{lang === 'ar' ? 'المعرّف بالإنجليزية (ID / Slug)' : 'Section ID (slug)'}</span>
                  <input
                    dir="ltr"
                    placeholder="intros"
                    value={sectionForm.id}
                    onChange={(e) =>
                      setSectionForm((f) => (f ? { ...f, id: e.target.value } : f))
                    }
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm font-mono text-[#F4F1EA]"
                  />
                </label>
              )}
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>{lang === 'ar' ? 'الاسم الكامل (عربي)' : 'Label (AR)'}</span>
                <input
                  required
                  value={sectionForm.labelAr}
                  onChange={(e) => {
                    const nextLabel = e.target.value;
                    setSectionForm((f) =>
                      f
                        ? {
                            ...f,
                            labelAr: nextLabel,
                            shortAr: f.shortArTouched ? f.shortAr : nextLabel,
                          }
                        : f,
                    );
                  }}
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>
                  {lang === 'ar' ? 'الاسم الكامل (إنجليزي - اختياري)' : 'Label (EN)'}
                </span>
                <input
                  dir="ltr"
                  value={sectionForm.labelEn}
                  onChange={(e) => {
                    const nextLabel = e.target.value;
                    setSectionForm((f) =>
                      f
                        ? {
                            ...f,
                            labelEn: nextLabel,
                            shortEn: f.shortEnTouched ? f.shortEn : nextLabel,
                          }
                        : f,
                    );
                  }}
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>{lang === 'ar' ? 'الاسم المختصر للقائمة (عربي)' : 'Short Nav Label (AR)'}</span>
                <input
                  value={sectionForm.shortAr}
                  onChange={(e) =>
                    setSectionForm((f) =>
                      f ? { ...f, shortAr: e.target.value, shortArTouched: true } : f,
                    )
                  }
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
                <p className="text-[11px] text-[#A19E95]/80">
                  {lang === 'ar'
                    ? 'يظهر في التبويبات والبطاقات؛ يتحدث تلقائياً مع الاسم الكامل ما لم تعدّله يدوياً.'
                    : 'Shown in tabs & cards; syncs automatically with the full label unless edited.'}
                </p>
              </label>
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>{lang === 'ar' ? 'الاسم المختصر (إنجليزي - اختياري)' : 'Short Nav Label (EN)'}</span>
                <input
                  dir="ltr"
                  value={sectionForm.shortEn}
                  onChange={(e) =>
                    setSectionForm((f) =>
                      f ? { ...f, shortEn: e.target.value, shortEnTouched: true } : f,
                    )
                  }
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#A19E95] sm:col-span-2">
                <span>{lang === 'ar' ? 'وصف القسم (عربي)' : 'Description (AR)'}</span>
                <textarea
                  rows={2}
                  value={sectionForm.descAr}
                  onChange={(e) =>
                    setSectionForm((f) => (f ? { ...f, descAr: e.target.value } : f))
                  }
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>
              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <label className="space-y-1 text-xs text-[#A19E95]">
                  <span>{lang === 'ar' ? 'أولوية البحث' : 'Search Boost'}</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={sectionForm.searchBoost}
                    onChange={(e) =>
                      setSectionForm((f) =>
                        f ? { ...f, searchBoost: Number(e.target.value) || 0 } : f,
                      )
                    }
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs text-[#A19E95]">
                  <span>{lang === 'ar' ? 'الترتيب' : 'Sort Order'}</span>
                  <input
                    type="number"
                    min={0}
                    value={sectionForm.sortOrder}
                    onChange={(e) =>
                      setSectionForm((f) =>
                        f ? { ...f, sortOrder: Number(e.target.value) || 0 } : f,
                      )
                    }
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] tabular-nums"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={sectionForm.isVisible}
                  onChange={(e) =>
                    setSectionForm((f) => (f ? { ...f, isVisible: e.target.checked } : f))
                  }
                  className="accent-[#E89B2D]"
                />
                {lang === 'ar' ? 'ظاهر في الموقع' : 'Visible on site'}
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={sectionForm.showInNav}
                  onChange={(e) =>
                    setSectionForm((f) => (f ? { ...f, showInNav: e.target.checked } : f))
                  }
                  className="accent-[#E89B2D]"
                />
                {lang === 'ar' ? 'إظهار في القائمة العلوية' : 'Show in navigation'}
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#272930]">
              <button
                type="button"
                onClick={() => setSectionForm(null)}
                className="px-4 py-2 rounded-lg border border-[#272930] text-sm text-[#F4F1EA]"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-semibold"
              >
                {t.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Section Confirmation Modal */}
      {deleteSectionTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-4"
          onClick={() => {
            if (!busy) setDeleteSectionTarget(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#272930] bg-[#141518] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-bold text-[#F4F1EA]">
              {lang === 'ar' ? 'تأكيد حذف القسم' : 'Delete Section'}
            </h3>
            <p className="text-sm text-[#A19E95] leading-relaxed">
              {lang === 'ar'
                ? `هل تريد حذف قسم "${deleteSectionTarget.labelAr}"؟`
                : `Are you sure you want to delete "${deleteSectionTarget.labelEn}"?`}
            </p>
            {deleteSectionTarget.id === 'objects' && objectsTotal > 0 && (
              <div className="rounded-xl border border-[#E89B2D]/40 bg-[#E89B2D]/10 px-3.5 py-2.5 text-xs text-[#F4F1EA] leading-relaxed">
                {lang === 'ar'
                  ? `تنبيه: هذا القسم مرتبط بمكتبة مدمجة تحتوي على ${objectsTotal.toLocaleString()} مجسم. يمكنك إخفاء القسم بدلاً من حذفه للحفاظ على الترابط.`
                  : `Note: This section is linked to a built-in catalog of ${objectsTotal.toLocaleString()} objects. Consider hiding it instead of deleting.`}
              </div>
            )}
            {deleteLinkedCount > 0 && (
              <label className="block space-y-2 text-xs text-[#A19E95]">
                <span>
                  {lang === 'ar'
                    ? `يحتوي هذا القسم على ${deleteLinkedCount} عنصر. اختر القسم الذي ستنقل إليه العناصر قبل الحذف:`
                    : `This section has ${deleteLinkedCount} items. Choose a section to move them to:`}
                </span>
                <select
                  value={reassignTargetId}
                  onChange={(e) => setReassignTargetId(e.target.value)}
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                >
                  {adminSections
                    .filter((s) => s.id !== deleteSectionTarget.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {getText(lang, s.labelAr, s.labelEn)}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#272930]">
              <button
                type="button"
                onClick={() => setDeleteSectionTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#272930] text-sm text-[#F4F1EA]"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={busy || (deleteLinkedCount > 0 && !reassignTargetId)}
                onClick={() => void handleConfirmDeleteSection()}
                className="px-5 py-2 rounded-lg bg-[#DC4C46] hover:bg-[#c43f39] text-white text-sm font-semibold"
              >
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Adaptive Catalog Item Editor Modal */}
      {itemForm && (
        <ItemEditorModal
          lang={lang}
          sections={adminSections}
          itemForm={itemForm}
          setItemForm={setItemForm}
          busy={busy}
          onClose={() => setItemForm(null)}
          onSave={handleSaveItem}
        />
      )}

      {/* Custom Page Editor Modal */}
      {pageForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPageForm(null)}
        >
          <form
            onSubmit={handleSavePage}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto scroll-thin scroll-momentum rounded-2xl border border-[#272930] bg-[#141518] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#272930] pb-4">
              <h3 className="text-lg font-bold">{pageForm.existingId ? t.edit : t.addNewPage}</h3>
              <button
                type="button"
                onClick={() => setPageForm(null)}
                className="p-1.5 text-[#A19E95] hover:text-[#F4F1EA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>{lang === 'ar' ? 'العنوان (عربي)' : 'Title (Arabic)'}</span>
                <input
                  required
                  value={pageForm.titleAr}
                  onChange={(e) =>
                    setPageForm((f) => (f ? { ...f, titleAr: e.target.value } : f))
                  }
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>{lang === 'ar' ? 'العنوان (إنجليزي)' : 'Title (English)'}</span>
                <input
                  required
                  dir="ltr"
                  value={pageForm.titleEn}
                  onChange={(e) =>
                    setPageForm((f) => (f ? { ...f, titleEn: e.target.value } : f))
                  }
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>Slug</span>
                <input
                  required
                  dir="ltr"
                  placeholder="server-rules"
                  value={pageForm.slug}
                  onChange={(e) =>
                    setPageForm((f) => (f ? { ...f, slug: e.target.value } : f))
                  }
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm font-mono text-[#F4F1EA]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#A19E95]">
                <span>{t.previewImage}</span>
                <input
                  dir="ltr"
                  placeholder="https://i.imgur.com/..."
                  value={pageForm.coverImageUrl}
                  onChange={(e) =>
                    setPageForm((f) => (f ? { ...f, coverImageUrl: e.target.value } : f))
                  }
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs text-[#A19E95]">
              <span>{lang === 'ar' ? 'المحتوى (عربي)' : 'Content (Arabic)'}</span>
              <textarea
                rows={4}
                value={pageForm.bodyAr}
                onChange={(e) =>
                  setPageForm((f) => (f ? { ...f, bodyAr: e.target.value } : f))
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
              />
            </label>

            <label className="block space-y-1 text-xs text-[#A19E95]">
              <span>{lang === 'ar' ? 'المحتوى (إنجليزي)' : 'Content (English)'}</span>
              <textarea
                rows={4}
                dir="ltr"
                value={pageForm.bodyEn}
                onChange={(e) =>
                  setPageForm((f) => (f ? { ...f, bodyEn: e.target.value } : f))
                }
                className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
              />
            </label>

            <div className="flex flex-wrap gap-5 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pageForm.isPublished}
                  onChange={(e) =>
                    setPageForm((f) => (f ? { ...f, isPublished: e.target.checked } : f))
                  }
                  className="accent-[#E89B2D]"
                />
                {t.published}
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={pageForm.showInNav}
                  onChange={(e) =>
                    setPageForm((f) => (f ? { ...f, showInNav: e.target.checked } : f))
                  }
                  className="accent-[#E89B2D]"
                />
                {lang === 'ar' ? 'إظهار في القائمة' : 'Feature in navigation'}
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#272930]">
              <button
                type="button"
                onClick={() => setPageForm(null)}
                className="px-4 py-2 rounded-lg border border-[#272930] text-sm text-[#F4F1EA]"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-semibold"
              >
                {t.save}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title={
          confirmDelete?.kind === 'item'
            ? lang === 'ar'
              ? 'تأكيد حذف العنصر'
              : 'Delete Entry'
            : confirmDelete?.kind === 'page'
              ? lang === 'ar'
                ? 'تأكيد حذف الصفحة'
                : 'Delete Page'
              : lang === 'ar'
                ? 'تأكيد إزالة المستخدم'
                : 'Remove User'
        }
        description={
          confirmDelete?.kind === 'item'
            ? lang === 'ar'
              ? 'هل تريد حذف هذا العنصر نهائياً؟ لا يمكن التراجع عن هذا الإجراء.'
              : 'Are you sure you want to permanently delete this entry? This action cannot be undone.'
            : confirmDelete?.kind === 'page'
              ? lang === 'ar'
                ? 'هل تريد حذف هذه الصفحة المخصصة نهائياً؟ لا يمكن التراجع عن هذا الإجراء.'
                : 'Are you sure you want to permanently delete this custom page? This action cannot be undone.'
              : lang === 'ar'
                ? 'هل تريد إزالة هذا المستخدم وصلاحياته من لوحة التحكم؟ لا يمكن التراجع عن هذا الإجراء.'
                : 'Are you sure you want to remove this user and their dashboard access? This action cannot be undone.'
        }
        targetLabel={confirmDelete?.label}
        confirmLabel={busy ? (lang === 'ar' ? 'جاري الحذف...' : 'Deleting...') : t.delete}
        cancelLabel={t.cancel}
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => setConfirmDelete(null)}
      />
    </div>
  );
}
