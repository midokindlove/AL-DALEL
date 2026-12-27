import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  Eye,
  FolderKanban,
  Lock,
  PenSquare,
  Pin,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { getText } from '../data/i18n';
import { matchesTokenGroups, normalizeSearchText, tokenizeSearchGroups } from '../lib/search';
import { formatShortDate, isValidSafeUrl } from '../lib/validation';
import {
  createBlogPostApi,
  deleteBlogCategoryApi,
  deleteBlogPostApi,
  fetchBlogAccessStatus,
  fetchBlogManageOverview,
  fetchPublicBlog,
  getCachedBlogAccess,
  getCachedPublicBlog,
  isBlogAccessFresh,
  isBlogCacheFresh,
  saveBlogCategoryApi,
  saveBlogSettingsApi,
  trackBlogPostView,
  updateBlogPostApi,
} from '../services/blogApi';
import type {
  BlogAccessStatus,
  BlogAccessUser,
  BlogCategory,
  BlogPost,
  BlogPublicResponse,
  BlogRole,
  BlogSettings,
} from '../types/blog';
import type { AppRole, DiscordUserProfile, Language } from '../types/portal';
import { ConfirmModal } from './ConfirmModal';
import { ResilientImage } from './ResilientImage';

interface BlogViewProps {
  lang: Language;
  discordUser: DiscordUserProfile | null;
  onOpenAuth: () => void;
  onSettingsChanged?: () => void;
  isSiteStaff?: boolean;
  onOpenSiteAdmin?: () => void;
}

const BLOG_ROLE_LABELS: Record<BlogRole, { ar: string; en: string }> = {
  author: { ar: 'كاتب مقالات', en: 'Author' },
  editor: { ar: 'محرر مدونة', en: 'Editor' },
  admin: { ar: 'مدير المدونة', en: 'Blog Admin' },
};

const APP_ROLE_LABELS: Record<AppRole, { ar: string; en: string }> = {
  admin: { ar: 'أدمن', en: 'Admin' },
  editor: { ar: 'محرر', en: 'Editor' },
  moderator: { ar: 'مشرف', en: 'Moderator' },
  member: { ar: 'عضو', en: 'Member' },
};

/** Safe lightweight structured text renderer (zero dangerouslySetInnerHTML). */
function SafeArticleBody({ text }: { text: string }) {
  const blocks = useMemo(() => {
    const lines = text.split(/\r?\n/);
    const out: Array<{ type: 'h2' | 'h3' | 'ul' | 'p'; text?: string; items?: string[] }> = [];
    let currentList: string[] = [];

    const flushList = () => {
      if (currentList.length > 0) {
        out.push({ type: 'ul', items: currentList });
        currentList = [];
      }
    };

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) {
        flushList();
        continue;
      }
      if (line.startsWith('### ')) {
        flushList();
        out.push({ type: 'h3', text: line.slice(4).trim() });
      } else if (line.startsWith('## ')) {
        flushList();
        out.push({ type: 'h2', text: line.slice(3).trim() });
      } else if (line.startsWith('- ') || line.startsWith('* ')) {
        currentList.push(line.slice(2).trim());
      } else {
        flushList();
        out.push({ type: 'p', text: line });
      }
    }
    flushList();
    return out;
  }, [text]);

  return (
    <div className="space-y-4 text-[15px] sm:text-base leading-[1.85] text-[#E6E2D8]">
      {blocks.map((block, idx) => {
        if (block.type === 'h2') {
          return (
            <h2 key={idx} className="text-xl sm:text-2xl font-bold text-[#F4F1EA] pt-4">
              {block.text}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3 key={idx} className="text-lg font-bold text-[#E89B2D] pt-2">
              {block.text}
            </h3>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc ps-6 space-y-2 text-[#D5D1C7]">
              {(block.items || []).map((li, liIdx) => (
                <li key={liIdx}>{li}</li>
              ))}
            </ul>
          );
        }
        return <p key={idx}>{block.text}</p>;
      })}
    </div>
  );
}

interface PostFormState {
  id?: string;
  titleAr: string;
  titleEn: string;
  slug: string;
  categoryId: string;
  excerptAr: string;
  excerptEn: string;
  contentAr: string;
  contentEn: string;
  coverImageUrl: string;
  tagsInput: string;
  isPinned: boolean;
  isPublished: boolean;
}

const EMPTY_FORM = (categoryId: string): PostFormState => ({
  titleAr: '',
  titleEn: '',
  slug: '',
  categoryId: categoryId || 'news',
  excerptAr: '',
  excerptEn: '',
  contentAr: '',
  contentEn: '',
  coverImageUrl: '',
  tagsInput: '',
  isPinned: false,
  isPublished: true,
});

export function BlogView({
  lang,
  discordUser,
  onOpenAuth,
  onSettingsChanged,
  isSiteStaff = false,
  onOpenSiteAdmin,
}: BlogViewProps) {
  const userId = discordUser?.id || null;
  const [publicBlog, setPublicBlog] = useState<BlogPublicResponse | null>(() =>
    getCachedPublicBlog(userId),
  );
  const [loadingPublic, setLoadingPublic] = useState(() => !getCachedPublicBlog(userId));
  const [blogAccess, setBlogAccess] = useState<BlogAccessStatus>(
    () =>
      getCachedBlogAccess(userId) || {
        authenticated: false,
        blogRole: null,
        canPublish: false,
        canEditAll: false,
        canManageAccess: false,
      },
  );

  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [activePost, setActivePost] = useState<BlogPost | null>(null);

  // Built-in standalone blog control panel state
  const [manageMode, setManageMode] = useState(false);
  const [manageTab, setManageTab] = useState<'posts' | 'categories' | 'access'>('posts');
  const [manageLoading, setManageLoading] = useState(false);
  const [managePosts, setManagePosts] = useState<BlogPost[]>([]);
  const [manageCategories, setManageCategories] = useState<BlogCategory[]>([]);
  const [manageSettings, setManageSettings] = useState<BlogSettings | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Post editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [postForm, setPostForm] = useState<PostFormState>(EMPTY_FORM('news'));
  const [savingPost, setSavingPost] = useState(false);

  // Category editor state
  const [catForm, setCatForm] = useState({ id: '', labelAr: '', labelEn: '', sortOrder: 1 });
  const [savingCat, setSavingCat] = useState(false);

  // Permissions / settings form state
  const [settingsDraft, setSettingsDraft] = useState<BlogSettings | null>(null);
  const [newUserId, setNewUserId] = useState('');
  const [newUserLabel, setNewUserLabel] = useState('');
  const [newUserRole, setNewUserRole] = useState<BlogRole>('author');
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'post'; post: BlogPost }
    | { kind: 'category'; cat: BlogCategory }
    | null
  >(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  const loadPublic = useCallback(
    async (force = false) => {
      const hasCached = Boolean(getCachedPublicBlog(userId));
      if (!hasCached) setLoadingPublic(true);
      try {
        const data = await fetchPublicBlog({ userId: userId || undefined, force });
        setPublicBlog(data);
      } catch {
        // keep previous state
      } finally {
        setLoadingPublic(false);
      }
    },
    [userId],
  );

  const loadAccess = useCallback(
    async (force = false) => {
      if (!userId) return;
      const status = await fetchBlogAccessStatus({ userId, force });
      setBlogAccess(status);
      if (!status.canPublish) {
        setManageMode(false);
      }
    },
    [userId],
  );

  const loadManageData = useCallback(async () => {
    setManageLoading(true);
    setFeedback(null);
    try {
      const data = await fetchBlogManageOverview();
      setManagePosts(data.posts);
      setManageCategories(data.categories);
      setManageSettings(data.settings);
      setSettingsDraft(data.settings);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحميل إدارة المدونة.' : 'Failed to load blog panel.',
      });
    } finally {
      setManageLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    const cached = getCachedPublicBlog(userId);
    if (cached) {
      setPublicBlog(cached);
      setLoadingPublic(false);
      if (!isBlogCacheFresh(userId)) {
        void loadPublic(false);
      }
      return;
    }
    void loadPublic(false);
  }, [userId, loadPublic]);

  useEffect(() => {
    if (!userId) {
      setBlogAccess({
        authenticated: false,
        blogRole: null,
        canPublish: false,
        canEditAll: false,
        canManageAccess: false,
      });
      setManageMode(false);
      return;
    }
    const cached = getCachedBlogAccess(userId);
    if (cached) {
      setBlogAccess(cached);
      if (!cached.canPublish) setManageMode(false);
      if (!isBlogAccessFresh(userId)) {
        void loadAccess(false);
      }
      return;
    }
    void loadAccess(false);
  }, [userId, loadAccess]);

  useEffect(() => {
    if (manageMode && blogAccess.canPublish) {
      void loadManageData();
    }
  }, [manageMode, blogAccess.canPublish, loadManageData]);

  const categoriesMap = useMemo(() => {
    const map = new Map<string, BlogCategory>();
    for (const c of publicBlog?.categories || []) map.set(c.id, c);
    return map;
  }, [publicBlog]);

  const searchIndexMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of publicBlog?.posts || []) {
      map.set(
        p.id,
        normalizeSearchText(
          [p.titleAr, p.titleEn, p.excerptAr, p.excerptEn, p.contentAr, p.contentEn, ...p.tags].join(
            ' ',
          ),
        ),
      );
    }
    return map;
  }, [publicBlog]);

  const filteredPosts = useMemo(() => {
    const groups = tokenizeSearchGroups(deferredSearchQuery);
    return (publicBlog?.posts || []).filter((p) => {
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      if (groups.length === 0) return true;
      const hay = searchIndexMap.get(p.id) || '';
      return matchesTokenGroups(hay, groups);
    });
  }, [publicBlog, selectedCat, deferredSearchQuery, searchIndexMap]);

  const openPost = (post: BlogPost) => {
    setActivePost(post);
    void trackBlogPostView(post.slug || post.id);
    setPublicBlog((prev) =>
      prev
        ? {
            ...prev,
            posts: prev.posts.map((p) =>
              p.id === post.id ? { ...p, viewsCount: p.viewsCount + 1 } : p,
            ),
          }
        : prev,
    );
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openCreateEditor = () => {
    const defaultCat = manageCategories[0]?.id || publicBlog?.categories[0]?.id || 'news';
    setPostForm(EMPTY_FORM(defaultCat));
    setEditorOpen(true);
    setFeedback(null);
  };

  const openEditEditor = (post: BlogPost) => {
    setPostForm({
      id: post.id,
      titleAr: post.titleAr,
      titleEn: post.titleEn,
      slug: post.slug,
      categoryId: post.categoryId,
      excerptAr: post.excerptAr,
      excerptEn: post.excerptEn,
      contentAr: post.contentAr,
      contentEn: post.contentEn,
      coverImageUrl: post.coverImageUrl,
      tagsInput: post.tags.join(', '),
      isPinned: post.isPinned,
      isPublished: post.isPublished,
    });
    setEditorOpen(true);
    setFeedback(null);
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPost(true);
    setFeedback(null);
    try {
      const payload = {
        titleAr: postForm.titleAr,
        titleEn: postForm.titleEn,
        slug: postForm.slug,
        categoryId: postForm.categoryId,
        excerptAr: postForm.excerptAr,
        excerptEn: postForm.excerptEn,
        contentAr: postForm.contentAr,
        contentEn: postForm.contentEn,
        coverImageUrl: postForm.coverImageUrl,
        tags: postForm.tagsInput,
        isPinned: postForm.isPinned,
        isPublished: postForm.isPublished,
      };
      if (postForm.id) {
        await updateBlogPostApi(postForm.id, payload);
      } else {
        await createBlogPostApi(payload);
      }
      setEditorOpen(false);
      await Promise.all([loadManageData(), loadPublic()]);
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم حفظ المقال بنجاح.' : 'Article saved successfully.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'فشل حفظ المقال.' : 'Save failed.',
      });
    } finally {
      setSavingPost(false);
    }
  };

  const handleTogglePublish = async (post: BlogPost) => {
    setFeedback(null);
    try {
      await updateBlogPostApi(post.id, { isPublished: !post.isPublished });
      await Promise.all([loadManageData(), loadPublic()]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحديث الحالة.' : 'Update failed.',
      });
    }
  };

  const handleTogglePin = async (post: BlogPost) => {
    setFeedback(null);
    try {
      await updateBlogPostApi(post.id, { isPinned: !post.isPinned });
      await Promise.all([loadManageData(), loadPublic()]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'تعذر تحديث التثبيت.' : 'Pin failed.',
      });
    }
  };

  const executeDeletePost = async (post: BlogPost) => {
    setFeedback(null);
    try {
      await deleteBlogPostApi(post.id);
      if (activePost?.id === post.id) setActivePost(null);
      await Promise.all([loadManageData(), loadPublic()]);
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم حذف المقال.' : 'Article deleted.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'فشل الحذف.' : 'Delete failed.',
      });
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCat(true);
    setFeedback(null);
    try {
      await saveBlogCategoryApi({
        id: catForm.id || undefined,
        labelAr: catForm.labelAr,
        labelEn: catForm.labelEn,
        sortOrder: Number(catForm.sortOrder) || manageCategories.length + 1,
      });
      setCatForm({ id: '', labelAr: '', labelEn: '', sortOrder: manageCategories.length + 2 });
      await Promise.all([loadManageData(), loadPublic()]);
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم حفظ التصنيف.' : 'Category saved.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'فشل حفظ التصنيف.' : 'Failed to save category.',
      });
    } finally {
      setSavingCat(false);
    }
  };

  const executeDeleteCategory = async (cat: BlogCategory) => {
    setFeedback(null);
    try {
      await deleteBlogCategoryApi(cat.id);
      await Promise.all([loadManageData(), loadPublic()]);
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم حذف التصنيف.' : 'Category deleted.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'فشل حذف التصنيف.' : 'Delete failed.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeletingTarget(true);
    try {
      if (confirmDelete.kind === 'post') {
        await executeDeletePost(confirmDelete.post);
      } else {
        await executeDeleteCategory(confirmDelete.cat);
      }
    } finally {
      setDeletingTarget(false);
      setConfirmDelete(null);
    }
  };

  const handleAddAllowedUser = () => {
    if (!settingsDraft) return;
    const id = newUserId.trim();
    if (!/^\d{15,25}$/.test(id)) {
      setFeedback({
        type: 'err',
        text: lang === 'ar' ? 'أدخل رقم Discord ID صحيح (15–25 رقماً).' : 'Enter a valid numeric Discord ID (15–25 digits).',
      });
      return;
    }
    if (settingsDraft.allowedUsers.some((u) => u.discordId === id)) {
      setFeedback({
        type: 'err',
        text: lang === 'ar' ? 'هذا المستخدم مضاف مسبقاً.' : 'This user is already listed.',
      });
      return;
    }
    const nextUser: BlogAccessUser = {
      discordId: id,
      label: newUserLabel.trim() || id,
      blogRole: newUserRole,
      addedAtMs: Date.now(),
      addedBy: discordUser?.username || 'admin',
    };
    setSettingsDraft({
      ...settingsDraft,
      allowedUsers: [...settingsDraft.allowedUsers, nextUser],
    });
    setNewUserId('');
    setNewUserLabel('');
    setFeedback(null);
  };

  const handleSaveSettings = async () => {
    if (!settingsDraft) return;
    setSavingSettings(true);
    setFeedback(null);
    try {
      await saveBlogSettingsApi({
        titleAr: settingsDraft.titleAr,
        titleEn: settingsDraft.titleEn,
        subtitleAr: settingsDraft.subtitleAr,
        subtitleEn: settingsDraft.subtitleEn,
        discordInviteUrl: settingsDraft.discordInviteUrl,
        allowedRoles: settingsDraft.allowedRoles,
        allowedUsers: settingsDraft.allowedUsers,
      });
      await Promise.all([loadManageData(), loadPublic()]);
      onSettingsChanged?.();
      setFeedback({
        type: 'ok',
        text: lang === 'ar' ? 'تم حفظ إعدادات وصلاحيات المدونة.' : 'Blog settings and permissions saved.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : lang === 'ar' ? 'فشل حفظ الإعدادات.' : 'Save failed.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const blogTitle = getText(
    lang,
    publicBlog?.settings.titleAr || 'مدونة الدليل',
    publicBlog?.settings.titleEn || 'AL DALEL Blog',
  );
  const blogSubtitle = getText(
    lang,
    publicBlog?.settings.subtitleAr || '',
    publicBlog?.settings.subtitleEn || '',
  );

  // Blog is publicly readable; management UI remains gated behind blogAccess.canPublish.

  // ---------- 1. BUILT-IN STANDALONE BLOG CONTROL PANEL ----------
  if (manageMode && blogAccess.canPublish) {
    const publishedCount = managePosts.filter((p) => p.isPublished).length;
    const draftCount = managePosts.length - publishedCount;
    const pinnedCount = managePosts.filter((p) => p.isPinned).length;
    const totalViews = managePosts.reduce((acc, p) => acc + p.viewsCount, 0);

    return (
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#272930]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-[#E89B2D] font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? `نظام إدارة المدونة المستقل · ${blogAccess.blogRole ? BLOG_ROLE_LABELS[blogAccess.blogRole].ar : ''}`
                  : `Independent Blog Panel · ${blogAccess.blogRole ? BLOG_ROLE_LABELS[blogAccess.blogRole].en : ''}`}
              </span>
            </div>
            <h1 className="font-display-gta text-2xl sm:text-3xl font-bold text-[#F4F1EA]">
              {lang === 'ar' ? 'لوحة تحكم المدونة' : 'Blog Control Panel'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openCreateEditor}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-bold transition-colors"
            >
              <Plus className="w-4 h-4" />
              {lang === 'ar' ? 'مقال جديد' : 'New Post'}
            </button>
            {isSiteStaff && onOpenSiteAdmin && (
              <button
                type="button"
                onClick={onOpenSiteAdmin}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E89B2D]/45 bg-[#E89B2D]/10 hover:bg-[#E89B2D]/20 text-xs font-semibold text-[#F2AE4B] transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                {lang === 'ar' ? 'لوحة تحكم الموقع' : 'Site Dashboard'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setManageMode(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D] text-xs font-semibold text-[#F4F1EA] transition-colors"
            >
              {lang === 'ar' ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
              {lang === 'ar' ? 'العودة للمدونة' : 'Back to Blog'}
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: lang === 'ar' ? 'منشورة' : 'Published', val: publishedCount },
            { label: lang === 'ar' ? 'مسودات' : 'Drafts', val: draftCount },
            { label: lang === 'ar' ? 'مثبتة' : 'Pinned', val: pinnedCount },
            { label: lang === 'ar' ? 'المشاهدات' : 'Total Views', val: totalViews },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-xl border border-[#272930] bg-[#141518] px-5 py-4"
            >
              <p className="text-xs text-[#A19E95]">{k.label}</p>
              <p className="text-2xl font-bold text-[#F4F1EA] tabular-nums mt-1">
                {k.val.toLocaleString()}
              </p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex flex-nowrap overflow-x-auto sm:flex-wrap scroll-thin scroll-momentum items-center gap-1 p-1 rounded-xl bg-[#141518] border border-[#272930] w-fit max-w-full">
          <button
            type="button"
            onClick={() => setManageTab('posts')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              manageTab === 'posts' ? 'bg-[#E89B2D] text-[#0B0C0E]' : 'text-[#A19E95] hover:text-[#F4F1EA]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'المقالات' : 'Posts'}
          </button>
          {blogAccess.canEditAll && (
            <button
              type="button"
              onClick={() => setManageTab('categories')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                manageTab === 'categories' ? 'bg-[#E89B2D] text-[#0B0C0E]' : 'text-[#A19E95] hover:text-[#F4F1EA]'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'التصنيفات' : 'Categories'}
            </button>
          )}
          {blogAccess.canManageAccess && (
            <button
              type="button"
              onClick={() => setManageTab('access')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                manageTab === 'access' ? 'bg-[#E89B2D] text-[#0B0C0E]' : 'text-[#A19E95] hover:text-[#F4F1EA]'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'الصلاحيات والإعدادات' : 'Permissions & Settings'}
            </button>
          )}
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-[#3B8A57]/60 bg-[#3B8A57]/15 text-[#7CE3A0]'
                : 'border-[#DC4C46]/60 bg-[#DC4C46]/15 text-[#F69894]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {manageLoading ? (
          manageTab === 'categories' ? (
            <div className="grid lg:grid-cols-5 gap-6 items-start animate-pulse" aria-busy="true" aria-live="polite">
              <div className="lg:col-span-2 rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-4">
                <div className="h-5 w-40 rounded bg-[#1B1D21]" />
                <div className="space-y-3">
                  <div className="h-10 rounded-lg bg-[#1B1D21]" />
                  <div className="h-10 rounded-lg bg-[#1B1D21]" />
                  <div className="h-10 rounded-lg bg-[#1B1D21]" />
                </div>
                <div className="h-10 rounded-xl bg-[#1B1D21]" />
              </div>
              <div className="lg:col-span-3 rounded-xl border border-[#272930] bg-[#141518] divide-y divide-[#272930]">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="p-4 flex items-center justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="h-4 w-44 rounded bg-[#1B1D21]" />
                      <div className="h-3 w-28 rounded bg-[#1B1D21]/70" />
                    </div>
                    <div className="h-8 w-20 rounded-lg bg-[#1B1D21]" />
                  </div>
                ))}
              </div>
            </div>
          ) : manageTab === 'access' ? (
            <div className="space-y-6 animate-pulse" aria-busy="true" aria-live="polite">
              <div className="grid lg:grid-cols-2 gap-6">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-4">
                    <div className="h-5 w-44 rounded bg-[#1B1D21]" />
                    <div className="h-10 rounded-lg bg-[#1B1D21]" />
                    <div className="h-10 rounded-lg bg-[#1B1D21]" />
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-lg bg-[#1B1D21]/70" />
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#272930] bg-[#141518] divide-y divide-[#272930] animate-pulse" aria-busy="true" aria-live="polite">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="h-3 w-56 max-w-[80%] rounded bg-[#1B1D21]/70" />
                    <div className="h-5 w-72 max-w-[90%] rounded bg-[#1B1D21]" />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="h-8 w-20 rounded-lg bg-[#1B1D21]" />
                    <div className="h-8 w-16 rounded-lg bg-[#1B1D21]" />
                    <div className="h-8 w-16 rounded-lg bg-[#1B1D21]" />
                  </div>
                </div>
              ))}
            </div>
          )
        ) : manageTab === 'posts' ? (
          <div className="rounded-xl border border-[#272930] bg-[#141518] overflow-hidden">
            {managePosts.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#A19E95]">
                {lang === 'ar' ? 'لا توجد مقالات بعد. ابدأ بإنشاء أول مقال.' : 'No posts yet. Create your first article.'}
              </div>
            ) : (
              <div className="divide-y divide-[#272930]">
                {managePosts.map((post) => {
                  const canModify = blogAccess.canEditAll || post.authorId === discordUser?.id;
                  const cat = manageCategories.find((c) => c.id === post.categoryId);
                  return (
                    <div
                      key={post.id}
                      className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#1B1D21]/60 transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#A19E95]">
                          <span className="text-[#E89B2D] font-semibold">
                            {cat ? getText(lang, cat.labelAr, cat.labelEn) : post.categoryId}
                          </span>
                          <span>·</span>
                          <span className={post.isPublished ? 'text-[#7CE3A0]' : 'text-[#E89B2D]'}>
                            {post.isPublished
                              ? lang === 'ar'
                                ? 'منشور'
                                : 'Published'
                              : lang === 'ar'
                                ? 'مسودة'
                                : 'Draft'}
                          </span>
                          {post.isPinned && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-[#E89B2D]">
                                <Pin className="w-3 h-3" />
                                {lang === 'ar' ? 'مثبت' : 'Pinned'}
                              </span>
                            </>
                          )}
                          <span>·</span>
                          <span>{post.authorName}</span>
                          <span>·</span>
                          <span className="tabular-nums">
                            {post.viewsCount.toLocaleString()} {lang === 'ar' ? 'مشاهدة' : 'views'}
                          </span>
                        </div>
                        <p className="text-sm sm:text-base font-bold text-[#F4F1EA] truncate">
                          {getText(lang, post.titleAr, post.titleEn)}
                        </p>
                      </div>

                      {canModify && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleTogglePublish(post)}
                            className="px-3 py-1.5 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-xs font-medium text-[#F4F1EA] transition-colors"
                          >
                            {post.isPublished
                              ? lang === 'ar'
                                ? 'تحويل لمسودة'
                                : 'Unpublish'
                              : lang === 'ar'
                                ? 'نشر الآن'
                                : 'Publish'}
                          </button>
                          {blogAccess.canEditAll && (
                            <button
                              type="button"
                              onClick={() => void handleTogglePin(post)}
                              className={`p-1.5 rounded-lg border transition-colors ${
                                post.isPinned
                                  ? 'border-[#E89B2D] text-[#E89B2D] bg-[#E89B2D]/10'
                                  : 'border-[#272930] text-[#A19E95] hover:text-[#F4F1EA]'
                              }`}
                              title={lang === 'ar' ? 'تثبيت / إلغاء تثبيت' : 'Pin / Unpin'}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditEditor(post)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-xs font-medium text-[#F4F1EA] transition-colors"
                          >
                            <PenSquare className="w-3.5 h-3.5" />
                            {lang === 'ar' ? 'تعديل' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingTarget}
                            onClick={() => setConfirmDelete({ kind: 'post', post })}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DC4C46]/40 text-xs font-medium text-[#F69894] hover:bg-[#DC4C46]/15 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {lang === 'ar' ? 'حذف' : 'Delete'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : manageTab === 'categories' && blogAccess.canEditAll ? (
          <div className="grid lg:grid-cols-5 gap-6 items-start">
            <form
              onSubmit={(e) => void handleSaveCategory(e)}
              className="lg:col-span-2 rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-4"
            >
              <h3 className="text-base font-bold">
                {lang === 'ar' ? 'إضافة / تعديل تصنيف' : 'Add / Edit Category'}
              </h3>
              <div className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'الاسم بالعربي' : 'Arabic Label'}</span>
                  <input
                    required
                    value={catForm.labelAr}
                    onChange={(e) => setCatForm((f) => ({ ...f, labelAr: e.target.value }))}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'الاسم بالإنجليزي' : 'English Label'}</span>
                  <input
                    required
                    dir="ltr"
                    value={catForm.labelEn}
                    onChange={(e) => setCatForm((f) => ({ ...f, labelEn: e.target.value }))}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'الترتيب' : 'Order'}</span>
                  <input
                    type="number"
                    min={1}
                    value={catForm.sortOrder}
                    onChange={(e) => setCatForm((f) => ({ ...f, sortOrder: Number(e.target.value) || 1 }))}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={savingCat}
                className="w-full px-4 py-2.5 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-bold disabled:opacity-60"
              >
                {savingCat ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : lang === 'ar' ? 'حفظ التصنيف' : 'Save Category'}
              </button>
            </form>

            <div className="lg:col-span-3 rounded-xl border border-[#272930] bg-[#141518] divide-y divide-[#272930]">
              {manageCategories.map((cat) => (
                <div key={cat.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#F4F1EA]">
                      {cat.labelAr} · <span className="text-[#A19E95] font-normal">{cat.labelEn}</span>
                    </p>
                    <p className="text-xs text-[#A19E95] font-mono" dir="ltr">
                      {cat.id} (#{cat.sortOrder})
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCatForm({
                          id: cat.id,
                          labelAr: cat.labelAr,
                          labelEn: cat.labelEn,
                          sortOrder: cat.sortOrder,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-xs"
                    >
                      {lang === 'ar' ? 'تعديل' : 'Edit'}
                    </button>
                    {manageCategories.length > 1 && (
                      <button
                        type="button"
                        disabled={deletingTarget}
                        aria-label={lang === 'ar' ? 'حذف التصنيف' : 'Delete category'}
                        onClick={() => setConfirmDelete({ kind: 'category', cat })}
                        className="p-1.5 rounded-lg border border-[#DC4C46]/40 text-[#F69894] hover:bg-[#DC4C46]/15 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : manageTab === 'access' && blogAccess.canManageAccess && settingsDraft ? (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Blog identity & Discord Invite */}
              <div className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-4">
                <h3 className="text-base font-bold">
                  {lang === 'ar' ? 'إعدادات المدونة ورابط الديسكورد' : 'Blog Identity & Discord Invite'}
                </h3>
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#A19E95]">{lang === 'ar' ? 'عنوان المدونة (عربي)' : 'Blog Title (AR)'}</span>
                    <input
                      value={settingsDraft.titleAr}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, titleAr: e.target.value })}
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A19E95]">{lang === 'ar' ? 'عنوان المدونة (إنجليزي)' : 'Blog Title (EN)'}</span>
                    <input
                      dir="ltr"
                      value={settingsDraft.titleEn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, titleEn: e.target.value })}
                      className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'وصف المدونة (عربي)' : 'Subtitle (AR)'}</span>
                  <input
                    value={settingsDraft.subtitleAr}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, subtitleAr: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'وصف المدونة (إنجليزي)' : 'Subtitle (EN)'}</span>
                  <input
                    dir="ltr"
                    value={settingsDraft.subtitleEn}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, subtitleEn: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-[#A19E95]">
                    {lang === 'ar'
                      ? 'رابط دعوة سيرفر الديسكورد (اختياري لزر الهيدر)'
                      : 'Discord Invite URL (used by header Join button)'}
                  </span>
                  <input
                    dir="ltr"
                    placeholder="https://discord.gg/yourcode"
                    value={settingsDraft.discordInviteUrl}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, discordInviteUrl: e.target.value })
                    }
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                  />
                </label>
              </div>

              {/* Independent Blog Permissions */}
              <div className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#E89B2D]" />
                    {lang === 'ar' ? 'صلاحيات المدونة المنفصلة' : 'Independent Blog Permissions'}
                  </h3>
                  <p className="text-xs text-[#A19E95]">
                    {lang === 'ar'
                      ? 'تحكم بمن يحق له النشر داخل المدونة فقط دون إعطائه صلاحية على لوحة تحكم الموقع الرئيسية.'
                      : 'Grant blog publishing access independently from the main portal CMS.'}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs text-[#A19E95]">
                    {lang === 'ar' ? 'الرتب المسموح لها بدخول إدارة المدونة:' : 'Allowed Discord Roles:'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(['admin', 'editor', 'moderator', 'member'] as AppRole[]).map((role) => {
                      const active = settingsDraft.allowedRoles.includes(role);
                      const locked = role === 'admin';
                      return (
                        <button
                          key={role}
                          type="button"
                          disabled={locked}
                          onClick={() => {
                            const next = active
                              ? settingsDraft.allowedRoles.filter((r) => r !== role)
                              : [...settingsDraft.allowedRoles, role];
                            setSettingsDraft({ ...settingsDraft, allowedRoles: next });
                          }}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#E89B2D] bg-[#E89B2D]/15 text-[#E89B2D]'
                              : 'border-[#272930] bg-[#0B0C0E] text-[#A19E95]'
                          } ${locked ? 'opacity-70 cursor-not-allowed' : ''}`}
                        >
                          {APP_ROLE_LABELS[role][lang]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#272930]">
                  <p className="text-xs text-[#A19E95]">
                    {lang === 'ar' ? 'إضافة مستخدم محدد بـ Discord ID:' : 'Grant individual Discord user:'}
                  </p>
                  <div className="grid sm:grid-cols-3 gap-2">
                    <input
                      dir="ltr"
                      placeholder="Discord ID"
                      value={newUserId}
                      onChange={(e) => setNewUserId(e.target.value)}
                      className="rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-xs font-mono text-[#F4F1EA]"
                    />
                    <input
                      placeholder={lang === 'ar' ? 'اسم توضيحي' : 'Display label'}
                      value={newUserLabel}
                      onChange={(e) => setNewUserLabel(e.target.value)}
                      className="rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-xs text-[#F4F1EA]"
                    />
                    <div className="flex gap-2">
                      <select
                        value={newUserRole}
                        onChange={(e) => setNewUserRole(e.target.value as BlogRole)}
                        className="flex-1 rounded-lg bg-[#0B0C0E] border border-[#272930] px-2 py-2 text-xs text-[#F4F1EA]"
                      >
                        <option value="author">{BLOG_ROLE_LABELS.author[lang]}</option>
                        <option value="editor">{BLOG_ROLE_LABELS.editor[lang]}</option>
                        <option value="admin">{BLOG_ROLE_LABELS.admin[lang]}</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleAddAllowedUser}
                        className="px-3 rounded-lg bg-[#1B1D21] border border-[#272930] hover:border-[#E89B2D] text-[#E89B2D]"
                      >
                        <UserPlus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {settingsDraft.allowedUsers.length > 0 && (
                    <div className="divide-y divide-[#272930] rounded-lg border border-[#272930] bg-[#0B0C0E] mt-2">
                      {settingsDraft.allowedUsers.map((u) => (
                        <div key={u.discordId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-semibold text-[#F4F1EA]">{u.label}</span>
                            <span className="text-[#A19E95] font-mono ms-2" dir="ltr">
                              {u.discordId}
                            </span>
                            <span className="text-[#E89B2D] ms-2">
                              ({BLOG_ROLE_LABELS[u.blogRole][lang]})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSettingsDraft({
                                ...settingsDraft,
                                allowedUsers: settingsDraft.allowedUsers.filter(
                                  (x) => x.discordId !== u.discordId,
                                ),
                              })
                            }
                            className="text-[#F69894] hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSaveSettings()}
                className="px-6 py-2.5 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-sm font-bold disabled:opacity-60"
              >
                {savingSettings
                  ? lang === 'ar'
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : lang === 'ar'
                    ? 'حفظ الصلاحيات والإعدادات'
                    : 'Save Permissions & Settings'}
              </button>
            </div>

            {manageSettings && (
              <p className="text-[11px] text-[#A19E95] text-end">
                {lang === 'ar' ? 'آخر تعديل بواسطة:' : 'Last updated by:'} {manageSettings.updatedBy}
              </p>
            )}
          </div>
        ) : null}

        {/* Post Editor Modal */}
        {editorOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-2.5 sm:p-4 safe-pb-modal"
            onClick={() => setEditorOpen(false)}
          >
            <form
              onSubmit={(e) => void handleSavePost(e)}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto scroll-thin scroll-momentum rounded-2xl border border-[#272930] bg-[#141518] p-4 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#272930] pb-4">
                <h2 className="text-lg font-bold">
                  {postForm.id
                    ? lang === 'ar'
                      ? 'تعديل المقال'
                      : 'Edit Article'
                    : lang === 'ar'
                      ? 'كتابة مقال جديد'
                      : 'Write New Article'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="p-1.5 rounded-lg text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <label className="space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'العنوان بالعربي' : 'Title (Arabic)'}</span>
                  <input
                    required
                    value={postForm.titleAr}
                    onChange={(e) => setPostForm({ ...postForm, titleAr: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'العنوان بالإنجليزي' : 'Title (English)'}</span>
                  <input
                    dir="ltr"
                    value={postForm.titleEn}
                    onChange={(e) => setPostForm({ ...postForm, titleEn: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'التصنيف' : 'Category'}</span>
                  <select
                    value={postForm.categoryId}
                    onChange={(e) => setPostForm({ ...postForm, categoryId: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  >
                    {manageCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {getText(lang, c.labelAr, c.labelEn)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'صورة الغلاف (رابط أو /assets/...)' : 'Cover Image URL'}</span>
                  <input
                    dir="ltr"
                    placeholder="/assets/maps/192447.jpg"
                    value={postForm.coverImageUrl}
                    onChange={(e) => setPostForm({ ...postForm, coverImageUrl: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA] font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'مقتطف عربي مختصر' : 'Short Excerpt (AR)'}</span>
                  <textarea
                    rows={2}
                    value={postForm.excerptAr}
                    onChange={(e) => setPostForm({ ...postForm, excerptAr: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A19E95]">{lang === 'ar' ? 'مقتطف إنجليزي مختصر' : 'Short Excerpt (EN)'}</span>
                  <textarea
                    rows={2}
                    dir="ltr"
                    value={postForm.excerptEn}
                    onChange={(e) => setPostForm({ ...postForm, excerptEn: e.target.value })}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="text-[#A19E95]">
                  {lang === 'ar'
                    ? 'محتوى المقال بالعربي (يدعم عناوين ## وقوائم - )'
                    : 'Arabic Content (supports ## headings and - bullets)'}
                </span>
                <textarea
                  rows={6}
                  required
                  value={postForm.contentAr}
                  onChange={(e) => setPostForm({ ...postForm, contentAr: e.target.value })}
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2.5 text-sm text-[#F4F1EA] leading-relaxed"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-[#A19E95]">
                  {lang === 'ar'
                    ? 'محتوى المقال بالإنجليزي (اختياري للواجهة الإنجليزية)'
                    : 'English Content (optional for English UI)'}
                </span>
                <textarea
                  rows={5}
                  dir="ltr"
                  value={postForm.contentEn}
                  onChange={(e) => setPostForm({ ...postForm, contentEn: e.target.value })}
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2.5 text-sm text-[#F4F1EA] leading-relaxed"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-[#A19E95]">{lang === 'ar' ? 'الوسوم (مفصولة بفاصلة)' : 'Tags (comma-separated)'}</span>
                <input
                  value={postForm.tagsInput}
                  onChange={(e) => setPostForm({ ...postForm, tagsInput: e.target.value })}
                  placeholder="MTA, شروحات, مودات"
                  className="w-full rounded-lg bg-[#0B0C0E] border border-[#272930] px-3 py-2 text-sm text-[#F4F1EA]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#272930]">
                <div className="flex flex-wrap items-center gap-5 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={postForm.isPublished}
                      onChange={(e) => setPostForm({ ...postForm, isPublished: e.target.checked })}
                      className="accent-[#E89B2D]"
                    />
                    <span>{lang === 'ar' ? 'نشر المقال فوراً' : 'Publish immediately'}</span>
                  </label>
                  {blogAccess.canEditAll && (
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={postForm.isPinned}
                        onChange={(e) => setPostForm({ ...postForm, isPinned: e.target.checked })}
                        className="accent-[#E89B2D]"
                      />
                      <span>{lang === 'ar' ? 'تثبيت أعلى المدونة' : 'Pin to top'}</span>
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="px-4 py-2 rounded-xl border border-[#272930] text-xs font-medium"
                  >
                    {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={savingPost}
                    className="px-5 py-2 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-bold disabled:opacity-60"
                  >
                    {savingPost
                      ? lang === 'ar'
                        ? 'جاري الحفظ...'
                        : 'Saving...'
                      : lang === 'ar'
                        ? 'حفظ المقال'
                        : 'Save Post'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        <ConfirmModal
          open={Boolean(confirmDelete)}
          title={
            confirmDelete?.kind === 'post'
              ? lang === 'ar'
                ? 'تأكيد حذف المقال'
                : 'Delete Article'
              : lang === 'ar'
                ? 'تأكيد حذف التصنيف'
                : 'Delete Category'
          }
          description={
            confirmDelete?.kind === 'post'
              ? lang === 'ar'
                ? 'هل أنت متأكد من حذف هذا المقال نهائياً؟ لا يمكن التراجع عن هذا الإجراء.'
                : 'Are you sure you want to permanently delete this article? This action cannot be undone.'
              : lang === 'ar'
                ? 'سيتم نقل جميع مقالات هذا التصنيف تلقائياً إلى أول تصنيف متاح قبل الحذف.'
                : 'All posts in this category will automatically move to the first available category.'
          }
          targetLabel={
            confirmDelete?.kind === 'post'
              ? getText(lang, confirmDelete.post.titleAr, confirmDelete.post.titleEn)
              : confirmDelete?.kind === 'category'
                ? getText(lang, confirmDelete.cat.labelAr, confirmDelete.cat.labelEn)
                : undefined
          }
          confirmLabel={
            deletingTarget
              ? lang === 'ar'
                ? 'جاري الحذف...'
                : 'Deleting...'
              : lang === 'ar'
                ? 'حذف'
                : 'Delete'
          }
          cancelLabel={lang === 'ar' ? 'إلغاء' : 'Cancel'}
          busy={deletingTarget}
          onConfirm={() => void handleConfirmDelete()}
          onClose={() => setConfirmDelete(null)}
        />
      </section>
    );
  }

  // ---------- 2. PUBLIC ARTICLE READER VIEW ----------
  if (activePost) {
    const cat = categoriesMap.get(activePost.categoryId);
    const bodyText =
      lang === 'en'
        ? activePost.contentEn || activePost.contentAr
        : activePost.contentAr || activePost.contentEn;
    const canModify =
      blogAccess.canPublish &&
      (blogAccess.canEditAll || activePost.authorId === discordUser?.id);

    return (
      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActivePost(null)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#E89B2D] hover:text-[#F2AE4B] transition-colors"
          >
            {lang === 'ar' ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            {lang === 'ar' ? 'العودة إلى مقالات المدونة' : 'Back to Blog'}
          </button>

          {canModify && (
            <button
              type="button"
              onClick={() => {
                setManageMode(true);
                void loadManageData().then(() => openEditEditor(activePost));
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#272930] hover:border-[#E89B2D] text-xs font-medium text-[#F4F1EA]"
            >
              <PenSquare className="w-3.5 h-3.5 text-[#E89B2D]" />
              {lang === 'ar' ? 'تعديل المقال' : 'Edit Article'}
            </button>
          )}
        </div>

        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#A19E95]">
            <span className="text-[#E89B2D] font-bold">
              {cat ? getText(lang, cat.labelAr, cat.labelEn) : activePost.categoryId}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              {lang === 'ar'
                ? `${activePost.readingMinutes} دقائق قراءة`
                : `${activePost.readingMinutes} min read`}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Eye className="w-3.5 h-3.5" />
              {activePost.viewsCount.toLocaleString()}
            </span>
            <span>·</span>
            <span className="tabular-nums">
              {formatShortDate(activePost.publishedAtMs || activePost.updatedAtMs, lang)}
            </span>
          </div>

          <h1 className="font-display-gta text-2xl sm:text-4xl font-extrabold leading-tight text-[#F4F1EA]">
            {getText(lang, activePost.titleAr, activePost.titleEn)}
          </h1>

          <div className="flex items-center gap-2.5 text-xs text-[#A19E95]">
            {activePost.authorAvatarUrl && isValidSafeUrl(activePost.authorAvatarUrl) ? (
              <img
                src={activePost.authorAvatarUrl}
                alt={activePost.authorName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-[#E89B2D]/20 text-[#E89B2D] flex items-center justify-center font-bold">
                {activePost.authorName.slice(0, 1)}
              </span>
            )}
            <span className="text-[#F4F1EA] font-medium">{activePost.authorName}</span>
          </div>
        </header>

        {activePost.coverImageUrl && isValidSafeUrl(activePost.coverImageUrl) && (
          <div className="aspect-[16/9] w-full rounded-2xl overflow-hidden border border-[#272930] bg-[#141518]">
            <ResilientImage
              src={activePost.coverImageUrl}
              alt={getText(lang, activePost.titleAr, activePost.titleEn)}
              className="w-full h-full object-cover"
              fallbackLabel={getText(lang, activePost.titleAr, activePost.titleEn)}
              priority
            />
          </div>
        )}

        <div className="rounded-2xl border border-[#272930] bg-[#141518] p-6 sm:p-10">
          <SafeArticleBody text={bodyText} />
        </div>
      </article>
    );
  }

  // ---------- 3. PUBLIC BLOG LISTING VIEW ----------
  const [featuredPost, ...otherPosts] = filteredPosts;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-[#272930]">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display-gta text-3xl sm:text-4xl font-extrabold text-[#F4F1EA]">
            {blogTitle}
          </h1>
          {blogSubtitle && (
            <p className="text-sm text-[#A19E95]">{blogSubtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {blogAccess.canPublish && (
            <button
              type="button"
              onClick={() => setManageMode(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-bold transition-colors"
            >
              <Settings className="w-4 h-4" />
              {lang === 'ar' ? 'إدارة المدونة' : 'Manage Blog'}
            </button>
          )}
          {isSiteStaff && onOpenSiteAdmin && (
            <button
              type="button"
              onClick={onOpenSiteAdmin}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E89B2D]/45 bg-[#E89B2D]/10 hover:bg-[#E89B2D]/20 text-xs font-semibold text-[#F2AE4B] transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              {lang === 'ar' ? 'لوحة تحكم الموقع' : 'Site Dashboard'}
            </button>
          )}
        </div>
      </div>

      {/* Category tabs & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-3 gap-1 w-full sm:flex sm:flex-wrap sm:items-center sm:w-fit p-1 rounded-xl bg-[#141518] border border-[#272930]">
          <button
            type="button"
            onClick={() => setSelectedCat('all')}
            className={`px-2.5 sm:px-3.5 py-2.5 sm:py-2 rounded-lg text-xs font-semibold text-center transition-colors truncate ${
              selectedCat === 'all'
                ? 'bg-[#E89B2D] text-[#0B0C0E]'
                : 'text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21]/60'
            }`}
          >
            {lang === 'ar' ? 'الكل' : 'All'}
          </button>
          {(publicBlog?.categories || []).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`px-2 sm:px-3.5 py-2.5 sm:py-2 rounded-lg text-xs font-medium text-center transition-colors truncate ${
                selectedCat === cat.id
                  ? 'bg-[#E89B2D] text-[#0B0C0E] font-semibold'
                  : 'text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21]/60'
              }`}
            >
              {getText(lang, cat.labelAr, cat.labelEn)}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#A19E95] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={lang === 'ar' ? 'ابحث في المقالات...' : 'Search articles...'}
            className="w-full rounded-xl bg-[#141518] border border-[#272930] focus:border-[#E89B2D] focus:outline-none ps-9 pe-3 py-2.5 text-xs text-[#F4F1EA]"
          />
        </div>
      </div>

      {loadingPublic ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-xl border border-[#272930] bg-[#141518] animate-pulse" />
          ))}
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-xl border border-[#272930] bg-[#141518] p-12 text-center space-y-3">
          <p className="text-sm text-[#A19E95]">
            {lang === 'ar' ? 'لا توجد مقالات مطابقة حالياً.' : 'No matching blog posts yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Featured / First Post */}
          {featuredPost && (
            <article
              onClick={() => openPost(featuredPost)}
              className="group grid md:grid-cols-5 rounded-2xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D]/60 overflow-hidden cursor-pointer transition-colors"
            >
              {featuredPost.coverImageUrl && isValidSafeUrl(featuredPost.coverImageUrl) && (
                <div className="md:col-span-3 aspect-[16/10] md:aspect-auto bg-[#0B0C0E] overflow-hidden">
                  <ResilientImage
                    src={featuredPost.coverImageUrl}
                    alt={getText(lang, featuredPost.titleAr, featuredPost.titleEn)}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    fallbackLabel={getText(lang, featuredPost.titleAr, featuredPost.titleEn)}
                    priority
                  />
                </div>
              )}
              <div
                className={`${
                  featuredPost.coverImageUrl ? 'md:col-span-2' : 'md:col-span-5'
                } p-6 sm:p-8 flex flex-col justify-center gap-4`}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#A19E95]">
                  <span className="text-[#E89B2D] font-bold">
                    {categoriesMap.get(featuredPost.categoryId)
                      ? getText(
                          lang,
                          categoriesMap.get(featuredPost.categoryId)!.labelAr,
                          categoriesMap.get(featuredPost.categoryId)!.labelEn,
                        )
                      : featuredPost.categoryId}
                  </span>
                  {featuredPost.isPinned && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-[#E89B2D]">
                        <Pin className="w-3 h-3" />
                        {lang === 'ar' ? 'مثبت' : 'Pinned'}
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span className="tabular-nums">
                    {formatShortDate(featuredPost.publishedAtMs || featuredPost.updatedAtMs, lang)}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold leading-snug text-[#F4F1EA] group-hover:text-[#E89B2D] transition-colors">
                  {getText(lang, featuredPost.titleAr, featuredPost.titleEn)}
                </h2>
                <p className="text-sm text-[#A19E95] leading-relaxed line-clamp-3">
                  {getText(lang, featuredPost.excerptAr, featuredPost.excerptEn)}
                </p>
                <div className="flex items-center justify-between text-xs text-[#A19E95] pt-2">
                  <span>{featuredPost.authorName}</span>
                  <span className="text-[#E89B2D] font-semibold">
                    {lang === 'ar' ? 'اقرأ المقال ←' : 'Read more →'}
                  </span>
                </div>
              </div>
            </article>
          )}

          {/* Remaining Posts Grid */}
          {otherPosts.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {otherPosts.map((post, idx) => {
                const cat = categoriesMap.get(post.categoryId);
                return (
                  <article
                    key={post.id}
                    onClick={() => openPost(post)}
                    className="group flex flex-col rounded-xl border border-[#272930] bg-[#141518] hover:border-[#E89B2D]/60 overflow-hidden cursor-pointer transition-colors"
                  >
                    {post.coverImageUrl && isValidSafeUrl(post.coverImageUrl) && (
                      <div className="aspect-[16/10] w-full bg-[#0B0C0E] overflow-hidden border-b border-[#272930]">
                        <ResilientImage
                          src={post.coverImageUrl}
                          alt={getText(lang, post.titleAr, post.titleEn)}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          fallbackLabel={getText(lang, post.titleAr, post.titleEn)}
                          eager={idx < 6}
                        />
                      </div>
                    )}
                    <div className="p-5 flex flex-col flex-1 gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#A19E95]">
                        <span className="text-[#E89B2D] font-semibold">
                          {cat ? getText(lang, cat.labelAr, cat.labelEn) : post.categoryId}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {formatShortDate(post.publishedAtMs || post.updatedAtMs, lang)}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#F4F1EA] leading-snug group-hover:text-[#E89B2D] transition-colors">
                        {getText(lang, post.titleAr, post.titleEn)}
                      </h3>
                      <p className="text-sm text-[#A19E95] leading-relaxed line-clamp-2 flex-1">
                        {getText(lang, post.excerptAr, post.excerptEn)}
                      </p>
                      <div className="flex items-center justify-between text-xs text-[#A19E95] pt-3 border-t border-[#272930]">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          {lang === 'ar' ? `${post.readingMinutes} د` : `${post.readingMinutes}m`}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Eye className="w-3.5 h-3.5" />
                          {post.viewsCount.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
