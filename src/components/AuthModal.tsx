import { useEffect, useState } from 'react';
import { Info, LogIn, RefreshCw, Shield, X } from 'lucide-react';
import { USE_EXTERNAL_WORKER, WORKER_AUTH_LOGIN_URL } from '../config/worker';
import { ROLE_LABELS, UI_COPY } from '../data/i18n';
import type { DiscordUserProfile, Language, OAuthConfigInfo } from '../types/portal';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  discordUser: DiscordUserProfile | null;
  oauthConfig: OAuthConfigInfo | null;
  onDiscordConnected: () => Promise<void>;
  onDiscordLogout: () => Promise<void>;
  onDiscordRefreshRoles: () => Promise<void>;
  onOpenAdmin: () => void;
  isStaff?: boolean;
  promptMessage?: string | null;
}

export function AuthModal({
  open,
  onClose,
  lang,
  discordUser,
  oauthConfig,
  onDiscordLogout,
  onDiscordRefreshRoles,
  onOpenAdmin,
  isStaff = false,
  promptMessage = null,
}: AuthModalProps) {
  const t = UI_COPY[lang];
  const [refreshing, setRefreshing] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStatusMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const discordAvailable = USE_EXTERNAL_WORKER || oauthConfig?.discordConfigured === true;

  const handleDiscordLogin = async () => {
    setError(null);
    setStatusMsg(null);

    if (USE_EXTERNAL_WORKER && WORKER_AUTH_LOGIN_URL) {
      window.location.assign(WORKER_AUTH_LOGIN_URL);
      return;
    }

    if (!discordAvailable) {
      setStatusMsg(t.discordNotConfigured);
      return;
    }

    setLoggingIn(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await resp.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!resp.ok || !data?.url) {
        throw new Error(data?.error || t.discordNotConfigured);
      }
      window.location.assign(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.discordNotConfigured);
      setLoggingIn(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    setStatusMsg(null);
    try {
      await onDiscordRefreshRoles();
      setStatusMsg(
        lang === 'ar' ? 'تم تحديث بيانات الحساب.' : 'Account status refreshed.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh account');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    setError(null);
    try {
      await onDiscordLogout();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logout failed');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 safe-pb-modal"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto scroll-thin scroll-momentum rounded-2xl border border-[#272930] bg-[#141518] p-5 sm:p-8 text-[#F4F1EA]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 mb-5">
          <h2 className="text-lg font-bold tracking-tight">
            {discordUser
              ? lang === 'ar'
                ? 'حساب الإدارة (Discord)'
                : 'Staff Account (Discord)'
              : lang === 'ar'
                ? 'دخول المسؤولين فقط'
                : 'Admins & Staff Sign In'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-2 rounded-lg text-[#A19E95] hover:text-[#F4F1EA] hover:bg-[#1B1D21] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="border-t border-[#272930] pt-5 space-y-4">
          {!discordUser && promptMessage && (
            <div
              role="alert"
              className={`rounded-xl border px-4 py-3 text-xs font-semibold leading-relaxed ${
                promptMessage.includes('غير مسؤول') || promptMessage.toLowerCase().includes('not an admin')
                  ? 'border-[#DC4C46]/50 bg-[#DC4C46]/12 text-[#F69894]'
                  : 'border-[#E89B2D]/40 bg-[#E89B2D]/10 text-[#F2AE4B]'
              }`}
            >
              {promptMessage}
            </div>
          )}
          {discordUser ? (
            <>
              <div className="flex items-center justify-between gap-3 bg-[#1B1D21] p-3.5 rounded-xl border border-[#272930]">
                <div className="flex items-center gap-3 min-w-0">
                  {discordUser.avatarUrl ? (
                    <img
                      src={discordUser.avatarUrl}
                      alt={discordUser.username}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-[#272930] flex items-center justify-center font-bold text-sm text-[#E89B2D] shrink-0">
                      {discordUser.username.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{discordUser.globalName}</p>
                    <p className="text-xs text-[#A19E95] font-mono truncate" dir="ltr">
                      @{discordUser.username}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#3B8A57] whitespace-nowrap shrink-0">
                  {ROLE_LABELS[discordUser.mappedRole][lang]}
                </span>
              </div>

              <div className={`grid gap-3 pt-1 ${isStaff ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                <button
                  type="button"
                  onClick={() => void handleRefresh()}
                  disabled={refreshing || loggingOut}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border border-[#272930] hover:border-[#E89B2D] text-[#F4F1EA] transition-colors whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  {t.refreshRoles}
                </button>
                {isStaff && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdmin();
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] transition-colors whitespace-nowrap"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    {t.adminPanel}
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="w-full py-2.5 text-xs font-medium text-[#DC4C46] hover:bg-[#DC4C46]/10 rounded-xl transition-colors"
              >
                {loggingOut
                  ? lang === 'ar'
                    ? 'جاري تسجيل الخروج...'
                    : 'Signing out...'
                  : t.signOut}
              </button>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[#A19E95] leading-relaxed">
                {lang === 'ar'
                  ? 'تسجيل الدخول مخصص للمسؤولين والإداريين فقط. يمكن لأي زائر تصفح الرئيسية والأقسام والمدونة بالكامل بدون تسجيل دخول.'
                  : 'Sign-in is strictly for admins and staff members only. Anyone can browse Home, Directory, and Blog without signing in.'}
              </p>
              {!discordAvailable && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#E89B2D]/35 bg-[#E89B2D]/10 px-4 py-3 text-xs text-[#F2AE4B] leading-relaxed">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'ar'
                      ? 'تسجيل الدخول عبر Discord يحتاج ضبط DISCORD_CLIENT_ID و DISCORD_CLIENT_SECRET في إعدادات البيئة.'
                      : 'Discord sign-in requires DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in environment secrets.'}
                  </span>
                </div>
              )}
              <button
                type="button"
                disabled={loggingIn || !discordAvailable}
                onClick={() => void handleDiscordLogin()}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                {loggingIn
                  ? lang === 'ar'
                    ? 'جاري التحويل...'
                    : 'Redirecting...'
                  : t.discordLoginBtn}
              </button>
            </div>
          )}
        </div>

        {statusMsg && (
          <p role="status" className="mt-4 text-xs text-[#3B8A57] bg-[#1B1D21] p-3 rounded-lg">
            {statusMsg}
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 text-xs text-[#DC4C46] bg-[#1B1D21] p-3 rounded-lg leading-relaxed">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
