import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { CustomPageModal } from './components/CustomPageModal';
import { DirectorySection } from './components/DirectorySection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { HeroSection } from './components/HeroSection';
import { Navbar, type ActiveView } from './components/Navbar';
import { PortalStatsStrip } from './components/PortalStatsStrip';
import { ServerStatusCard } from './components/ServerStatusCard';
import { ItemDetailModal } from './components/ItemDetailModal';
import {
  normalizeWorkerUser,
  USE_EXTERNAL_WORKER,
  WORKER_AUTH_LOGOUT_URL,
  WORKER_AUTH_ME_URL,
} from './config/worker';
import { STARTER_SECTIONS, STARTER_SITE_CONTENT } from './data/starterData';
import { isCommandSection, isObjectsSection } from './lib/catalog';
import { clearBlogCache, prefetchBlogBundle } from './services/blogApi';
import {
  fetchAdminServerStatus,
  fetchObjectsCatalog,
  fetchPublicPortalData,
  subscribePortalSync,
  trackItemView,
  type ObjectsCategoryOption,
} from './services/portalApi';
import type {
  CatalogItem,
  CategoryId,
  CustomPage,
  DiscordServerStatus,
  DiscordUserProfile,
  Language,
  OAuthConfigInfo,
  PortalSection,
  SiteContent,
  SiteSettings,
} from './types/portal';

const BlogView = lazy(() =>
  import('./components/BlogView').then((mod) => ({ default: mod.BlogView })),
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((mod) => ({ default: mod.AdminDashboard })),
);

const LANG_STORAGE_KEY = 'aldalel_lang';

function readInitialLang(): Language {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

function ViewFallback() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-4">
      <div className="h-10 w-56 rounded-xl bg-[#141518] border border-[#272930] animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="h-60 rounded-xl bg-[#141518] border border-[#272930] animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}

export function App() {
  const [lang, setLang] = useState<Language>(readInitialLang);
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>('all');

  const [sections, setSections] = useState<PortalSection[]>(STARTER_SECTIONS);
  const [siteContent, setSiteContent] = useState<SiteContent>(STARTER_SITE_CONTENT);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [pages, setPages] = useState<CustomPage[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  const [objectCategories, setObjectCategories] = useState<ObjectsCategoryOption[]>([]);
  const [objectsTotalCount, setObjectsTotalCount] = useState<number | null>(null);

  const [discordUser, setDiscordUser] = useState<DiscordUserProfile | null>(null);
  const [oauthConfig, setOauthConfig] = useState<OAuthConfigInfo | null>(null);
  const [serverStatus, setServerStatus] = useState<DiscordServerStatus | null>(null);
  const [loadingServerStatus, setLoadingServerStatus] = useState(false);

  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [selectedCustomPage, setSelectedCustomPage] = useState<CustomPage | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authPromptMessage, setAuthPromptMessage] = useState<string | null>(null);

  const isStaff = Boolean(
    discordUser &&
      (discordUser.mappedRole === 'admin' ||
        discordUser.mappedRole === 'editor' ||
        discordUser.mappedRole === 'moderator'),
  );

  // Sync document direction & language attribute
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  // Load public catalog & metadata from Express API
  const refreshPublic = useCallback(async (bypassCache = false) => {
    try {
      const data = await fetchPublicPortalData(bypassCache);
      if (data.sections.length > 0) setSections(data.sections);
      if (data.siteContent) setSiteContent(data.siteContent);
      setItems(data.items);
      setPages(data.pages);
      setSiteSettings(data.settings);
    } catch {
      // Keep previous state cleanly on transient failure
    } finally {
      setLoadingData(false);
    }
  }, []);

  // Load lightweight objects count & categories for stats strip & filter dropdown
  const refreshObjectsSummary = useCallback(async () => {
    try {
      const data = await fetchObjectsCatalog({ page: 1, limit: 1 });
      setObjectsTotalCount(data.total);
      setObjectCategories(data.categories);
    } catch {
      setObjectsTotalCount((prev) => prev ?? 0);
    }
  }, []);

  // Stable identity: reading the language at call time keeps a language toggle
  // from re-creating refreshAuth and re-running every boot request.
  const getNotStaffMessage = useCallback(
    () =>
      document.documentElement.lang === 'en'
        ? 'You are not an admin or staff member — Sign-in is restricted to admins and staff only.'
        : 'أنت غير مسؤول أو إداري — تسجيل الدخول مخصص للمسؤولين فقط.',
    [],
  );

  const openAuthWithPrompt = useCallback((prompt?: string) => {
    setAuthPromptMessage(prompt || null);
    setAuthModalOpen(true);
  }, []);

  // Check authentication status against same-origin Express backend (or opt-in Worker)
  const refreshAuth = useCallback(async () => {
    try {
      if (USE_EXTERNAL_WORKER && WORKER_AUTH_ME_URL) {
        const resp = await fetch(WORKER_AUTH_ME_URL, { credentials: 'include' });
        if (!resp.ok) {
          setDiscordUser(null);
          return;
        }
        const json = await resp.json().catch(() => null);
        const normalized = normalizeWorkerUser(json);
        if (normalized && normalized.mappedRole === 'member') {
          setDiscordUser(null);
          if (WORKER_AUTH_LOGOUT_URL) {
            void fetch(WORKER_AUTH_LOGOUT_URL, { method: 'POST', credentials: 'include' }).catch(
              () => undefined,
            );
          }
          openAuthWithPrompt(getNotStaffMessage());
          return;
        }
        setDiscordUser(normalized);
        return;
      }

      const [cfgResp, statusResp] = await Promise.all([
        fetch('/api/auth/config', { credentials: 'include', cache: 'no-store' }),
        fetch('/api/auth/status', { credentials: 'include', cache: 'no-store' }),
      ]);

      if (cfgResp.ok) {
        const cfg = (await cfgResp.json().catch(() => null)) as OAuthConfigInfo | null;
        if (cfg) setOauthConfig(cfg);
      }

      if (statusResp.ok) {
        const st = (await statusResp.json().catch(() => null)) as {
          connected?: boolean;
          user?: unknown;
          reason?: string;
          error?: string;
        } | null;
        if (st?.connected && st.user) {
          const normalized = normalizeWorkerUser(st.user);
          if (normalized && normalized.mappedRole === 'member') {
            setDiscordUser(null);
            openAuthWithPrompt(getNotStaffMessage());
            return;
          }
          setDiscordUser(normalized);
        } else {
          setDiscordUser(null);
          if (st?.reason === 'not_staff') {
            openAuthWithPrompt(st.error || getNotStaffMessage());
          }
        }
      } else {
        setDiscordUser(null);
      }
    } catch {
      setDiscordUser(null);
    }
  }, [getNotStaffMessage, openAuthWithPrompt]);

  const handleDiscordRefreshRoles = useCallback(async () => {
    if (USE_EXTERNAL_WORKER) {
      await refreshAuth();
      return;
    }
    const resp = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    });
    const data = (await resp.json().catch(() => null)) as {
      connected?: boolean;
      user?: unknown;
      error?: string;
    } | null;
    if (!resp.ok) {
      throw new Error(data?.error || 'Failed to refresh Discord roles');
    }
    if (data?.user) {
      setDiscordUser(normalizeWorkerUser(data.user));
    }
  }, [refreshAuth]);

  const handleDiscordLogout = useCallback(async () => {
    const logoutUrl =
      USE_EXTERNAL_WORKER && WORKER_AUTH_LOGOUT_URL ? WORKER_AUTH_LOGOUT_URL : '/api/auth/logout';
    await fetch(logoutUrl, {
      method: 'POST',
      credentials: 'include',
    });
    clearBlogCache();
    setDiscordUser(null);
    setServerStatus(null);
    if (activeView === 'admin') {
      setActiveView('home');
    }
  }, [activeView]);

  const refreshServerStatus = useCallback(
    async (force = false) => {
      if (!isStaff) return;
      setLoadingServerStatus(true);
      try {
        const st = await fetchAdminServerStatus(force);
        setServerStatus(st);
      } catch {
        // Non-fatal staff strip check
      } finally {
        setLoadingServerStatus(false);
      }
    },
    [isStaff],
  );

  // Initial parallel boot
  useEffect(() => {
    void refreshPublic(false);
    void refreshObjectsSummary();
    void refreshAuth();
  }, [refreshPublic, refreshObjectsSummary, refreshAuth]);

  // Prefetch public blog quietly in background
  useEffect(() => {
    prefetchBlogBundle(discordUser?.id);
  }, [discordUser?.id]);

  // Fetch Discord server status strip for signed-in staff only
  useEffect(() => {
    if (isStaff && activeView === 'home') {
      void refreshServerStatus(false);
    }
  }, [isStaff, activeView, refreshServerStatus]);

  // Cross-tab sync listener
  useEffect(() => {
    return subscribePortalSync((scope) => {
      if (scope === 'content' || scope === 'all') void refreshPublic(true);
      if (scope === 'auth' || scope === 'all') void refreshAuth();
      if (scope === 'settings') void refreshPublic(true);
    });
  }, [refreshPublic, refreshAuth]);

  // Listen for OAuth errors/success (URL redirect param, postMessage, BroadcastChannel)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth_error') === 'not_staff') {
      openAuthWithPrompt(getNotStaffMessage());
      params.delete('auth_error');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }

    const handleAuthPayload = (data: unknown) => {
      if (!data || typeof data !== 'object') return;
      const msg = data as { type?: string; error?: string; code?: string };
      if (msg.type === 'OAUTH_AUTH_SUCCESS') {
        void refreshAuth();
      } else if (msg.type === 'OAUTH_AUTH_ERROR') {
        setDiscordUser(null);
        openAuthWithPrompt(msg.code === 'not_staff' ? getNotStaffMessage() : msg.error || getNotStaffMessage());
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      handleAuthPayload(event.data);
    };
    window.addEventListener('message', onMessage);

    let ch: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        ch = new BroadcastChannel('al_dalel_auth_channel');
        ch.onmessage = (event) => handleAuthPayload(event.data);
      }
    } catch {
      ch = null;
    }

    return () => {
      window.removeEventListener('message', onMessage);
      try {
        ch?.close();
      } catch {
        // Ignore
      }
    };
  }, [getNotStaffMessage, openAuthWithPrompt, refreshAuth]);

  // Computed stats (null while loading so UI renders clean skeletons instead of 0 flash)
  const publishedItems = useMemo(() => items.filter((i) => i.isPublished), [items]);

  const statsValues = useMemo(() => {
    if (loadingData || objectsTotalCount === null) {
      return {
        totalEntries: null,
        commandsCount: null,
        objectsAndAssetsCount: null,
        sectionsCount: null,
      };
    }
    const commandsCount = publishedItems.filter((i) => isCommandSection(i.category)).length;
    const nonCommandAssets = publishedItems.filter(
      (i) => !isCommandSection(i.category) && !isObjectsSection(i.category),
    ).length;
    const objectsAndAssetsCount = objectsTotalCount + nonCommandAssets;
    const totalEntries = publishedItems.length + objectsTotalCount;
    const sectionsCount = sections.filter((s) => s.isVisible).length;
    return {
      totalEntries,
      commandsCount,
      objectsAndAssetsCount,
      sectionsCount,
    };
  }, [loadingData, objectsTotalCount, publishedItems, sections]);

  const navCustomPages = useMemo(
    () => pages.filter((p) => p.isPublished && p.showInNav),
    [pages],
  );

  const handleSelectItem = useCallback((item: CatalogItem) => {
    setSelectedItem(item);
    void trackItemView(item.id);
  }, []);

  const handleJumpToDirectory = useCallback(() => {
    if (activeView !== 'home') {
      setActiveView('home');
      setTimeout(() => {
        document.getElementById('directory')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById('directory')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeView]);

  const handleJumpToCategory = useCallback(
    (categoryId: CategoryId) => {
      setSelectedCategory(categoryId);
      handleJumpToDirectory();
    },
    [handleJumpToDirectory],
  );

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-[#0B0C0E] text-[#F4F1EA]">
        <Navbar
          lang={lang}
          activeView={activeView}
          siteContent={siteContent}
          navCustomPages={navCustomPages}
          discordUser={discordUser}
          discordInviteUrl={siteSettings?.guildInviteUrl}
          isStaff={isStaff}
          onNavigateHome={() => {
            setActiveView('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onJumpToDirectory={handleJumpToDirectory}
          onNavigateBlog={() => {
            setActiveView('blog');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenAdmin={() => {
            if (isStaff) {
              setActiveView('admin');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              openAuthWithPrompt(
                lang === 'ar'
                  ? 'لوحة التحكم متاحة لفريق الإدارة فقط.'
                  : 'Admin dashboard is restricted to staff.',
              );
            }
          }}
          onOpenAuth={() => openAuthWithPrompt()}
          onOpenCustomPage={(page) => setSelectedCustomPage(page)}
          onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
        />

        <main className="flex-1">
          {activeView === 'blog' ? (
            <Suspense fallback={<ViewFallback />}>
              <BlogView
                lang={lang}
                discordUser={discordUser}
                onOpenAuth={() => openAuthWithPrompt()}
                isSiteStaff={isStaff}
                onOpenSiteAdmin={() => setActiveView('admin')}
              />
            </Suspense>
          ) : activeView === 'admin' && isStaff ? (
            <Suspense fallback={<ViewFallback />}>
              <AdminDashboard
                lang={lang}
                discordUser={discordUser}
                oauthConfig={oauthConfig}
                publicSections={sections}
                siteContent={siteContent}
                publicItems={items}
                publicPages={pages}
                siteSettings={siteSettings}
                onRefreshPublic={() => refreshPublic(true)}
                onRefreshAuth={refreshAuth}
                onOpenAuth={() => openAuthWithPrompt()}
                onBackToSite={() => setActiveView('home')}
                onDiscordRefreshRoles={handleDiscordRefreshRoles}
              />
            </Suspense>
          ) : (
            <>
              <HeroSection
                lang={lang}
                siteContent={siteContent}
                items={items}
                sections={sections}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onSelectItem={handleSelectItem}
                onJumpToCategory={handleJumpToCategory}
              />

              <PortalStatsStrip
                lang={lang}
                loading={loadingData || objectsTotalCount === null}
                totalEntries={statsValues.totalEntries}
                commandsCount={statsValues.commandsCount}
                objectsAndAssetsCount={statsValues.objectsAndAssetsCount}
                sectionsCount={statsValues.sectionsCount}
              />

              {isStaff && (
                <ServerStatusCard
                  lang={lang}
                  status={serverStatus}
                  loading={loadingServerStatus}
                  variant="strip"
                  onRefresh={() => void refreshServerStatus(true)}
                  onOpenSettings={() => setActiveView('admin')}
                  canConfigure={discordUser?.mappedRole === 'admin'}
                />
              )}

              <DirectorySection
                lang={lang}
                sections={sections}
                items={items}
                loadingData={loadingData}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                selectedCategory={selectedCategory}
                onCategoryChange={setSelectedCategory}
                objectCategories={objectCategories}
                objectsTotalCount={objectsTotalCount}
                onSelectItem={handleSelectItem}
              />
            </>
          )}
        </main>

        <Footer
          lang={lang}
          siteContent={siteContent}
          discordInviteUrl={siteSettings?.guildInviteUrl}
          onNavigateHome={() => {
            setActiveView('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onNavigateBlog={() => {
            setActiveView('blog');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onJumpToDirectory={handleJumpToDirectory}
        />

        <ItemDetailModal
          item={selectedItem}
          lang={lang}
          sections={sections}
          onClose={() => setSelectedItem(null)}
        />

        <CustomPageModal
          page={selectedCustomPage}
          lang={lang}
          onClose={() => setSelectedCustomPage(null)}
        />

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          lang={lang}
          discordUser={discordUser}
          oauthConfig={oauthConfig}
          onDiscordConnected={refreshAuth}
          onDiscordLogout={handleDiscordLogout}
          onDiscordRefreshRoles={handleDiscordRefreshRoles}
          onOpenAdmin={() => setActiveView('admin')}
          isStaff={isStaff}
          promptMessage={authPromptMessage}
        />
      </div>
    </ErrorBoundary>
  );
}

export default App;
