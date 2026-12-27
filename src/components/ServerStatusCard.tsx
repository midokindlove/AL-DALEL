import { Bot, Lock, RefreshCw, Server, Settings, Users, Wifi, WifiOff } from 'lucide-react';
import type { DiscordServerStatus, Language } from '../types/portal';

interface ServerStatusCardProps {
  lang: Language;
  status: DiscordServerStatus | null;
  loading: boolean;
  variant: 'strip' | 'card';
  onRefresh: () => void;
  onOpenSettings?: () => void;
  canConfigure?: boolean;
}

export function ServerStatusCard({
  lang,
  status,
  loading,
  variant,
  onRefresh,
  onOpenSettings,
  canConfigure = false,
}: ServerStatusCardProps) {
  const isAr = lang === 'ar';

  const badge = (() => {
    if (!status && loading) {
      return {
        label: isAr ? 'جاري الفحص...' : 'Checking...',
        cls: 'border-[#272930] bg-[#1B1D21] text-[#A19E95]',
        dot: 'bg-[#A19E95] animate-pulse',
      };
    }
    if (status?.status === 'online') {
      return {
        label: isAr ? 'متصل' : 'Online',
        cls: 'border-[#3B8A57]/40 bg-[#3B8A57]/12 text-[#5FD089]',
        dot: 'bg-[#4ADE80]',
      };
    }
    if (status?.status === 'offline') {
      return {
        label: isAr ? 'غير متصل' : 'Offline',
        cls: 'border-[#DC4C46]/40 bg-[#DC4C46]/12 text-[#F2827D]',
        dot: 'bg-[#DC4C46]',
      };
    }
    return {
      label: isAr ? 'غير مهيأ' : 'Not configured',
      cls: 'border-[#E89B2D]/40 bg-[#E89B2D]/10 text-[#F2AE4B]',
      dot: 'bg-[#E89B2D]',
    };
  })();

  const formatCount = (n: number | null | undefined) => {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
    return n.toLocaleString();
  };

  const serverTitle =
    status?.serverName || (isAr ? 'حالة سيرفر Discord' : 'Discord Server Status');

  const unconfiguredHint = isAr
    ? 'أضف رابط دعوة السيرفر أو Bot Token + Guild ID من إعدادات الديسكورد لعرض الأعداد الحقيقية مباشرة.'
    : 'Add a Discord invite link or Bot Token + Guild ID in Discord Settings to display live counts.';

  const offlineHint = isAr
    ? 'تعذر الاتصال بالسيرفر الآن. تحقق من رابط الدعوة أو إعدادات البوت ثم أعد المحاولة.'
    : 'Unable to reach Discord right now. Check the invite link or bot settings and retry.';

  const botsHint = (() => {
    if (!status || status.status !== 'online') return null;
    if (status.botsStatus === 'ready') return null;
    if (status.botsStatus === 'needs_bot') {
      return isAr
        ? 'لإظهار عدد البوتات أونلاين/أوفلاين: أضف Bot Token + Guild ID وفعّل Server Members و Presence Intent للبوت.'
        : 'To show online/offline bots: add Bot Token + Guild ID and enable Server Members & Presence Intents.';
    }
    if (status.botsStatus === 'missing_intents') {
      return isAr
        ? 'فعّل Presence Intent و Server Members Intent في Discord Developer Portal لإظهار حالة البوتات.'
        : 'Enable Presence & Server Members Intents in the Discord Developer Portal to show live bot counts.';
    }
    if (status.botsStatus === 'connecting') {
      return isAr ? 'جاري جلب حالة البوتات...' : 'Fetching live bot status...';
    }
    return isAr ? 'تعذر جلب حالة البوتات حالياً.' : 'Bot presence is currently unavailable.';
  })();

  if (variant === 'strip') {
    const statusTextColor =
      status?.status === 'online'
        ? 'text-[#5FD089]'
        : status?.status === 'offline'
          ? 'text-[#F2827D]'
          : !status && loading
            ? 'text-[#A19E95]'
            : 'text-[#F2AE4B]';

    return (
      <section
        aria-label={isAr ? 'حالة سيرفر Discord للمسؤولين' : 'Discord server status for staff'}
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6"
      >
        <div className="rounded-xl border border-[#5865F2]/30 bg-[#5865F2]/[0.06] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[#5865F2]/20 bg-[#5865F2]/[0.06]">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#C7CEFF]">
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="w-3.5 h-3.5 text-[#7984F5] shrink-0"
              >
                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
              </svg>
              <span>{isAr ? 'سيرفر Discord' : 'Discord Server'}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-[#A6B0FA]/90 whitespace-nowrap">
              <Lock className="w-2.5 h-2.5 shrink-0" />
              {isAr ? 'ظاهر للمسؤولين فقط' : 'Staff only'}
            </span>
          </div>

          <div className="px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3.5 md:gap-6">
            <div className="flex items-center gap-3 min-w-0">
              {status?.serverIconUrl ? (
                <img
                  src={status.serverIconUrl}
                  alt={serverTitle}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover border border-[#5865F2]/30 shrink-0"
                />
              ) : (
                <span className="w-10 h-10 rounded-xl bg-[#5865F2]/15 border border-[#5865F2]/30 flex items-center justify-center shrink-0">
                  <Server className="w-4 h-4 text-[#A6B0FA]" />
                </span>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#F4F1EA] truncate leading-tight">
                  {serverTitle}
                </p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] mt-1">
                  <span className={`inline-flex items-center gap-1.5 font-medium ${statusTextColor}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                    {badge.label}
                  </span>
                  {status?.source && status?.status === 'online' && (
                    <>
                      <span aria-hidden="true" className="text-[#5865F2]/40">·</span>
                      <span className="text-[#A19E95]">
                        {status.source === 'bot'
                          ? isAr ? 'بيانات مباشرة' : 'Live via bot'
                          : isAr ? 'عبر رابط الدعوة' : 'Via invite'}
                      </span>
                    </>
                  )}
                </div>
                {(status?.status === 'unconfigured' || status?.status === 'offline') ? (
                  <p className="text-[11px] text-[#A19E95] mt-0.5 truncate max-w-xl">
                    {status.status === 'unconfigured' ? unconfiguredHint : offlineHint}
                  </p>
                ) : botsHint ? (
                  <p className="text-[11px] text-[#A6B0FA]/80 mt-0.5 max-w-xl leading-snug">
                    {botsHint}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2.5 shrink-0">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 sm:flex-initial">
                {/* Members Group */}
                <div className="grid grid-cols-3 md:flex md:items-center rounded-lg border border-[#5865F2]/20 bg-[#0B0C0E]/55 overflow-hidden flex-1 sm:flex-initial">
                  <div className="px-2.5 sm:px-4 py-2 text-center md:min-w-[74px]">
                    <p className="text-[10px] font-medium text-[#A19E95] leading-none whitespace-nowrap">
                      {isAr ? 'الأعضاء' : 'Members'}
                    </p>
                    <p className="text-sm sm:text-base font-bold text-[#F4F1EA] tabular-nums leading-tight mt-1">
                      {formatCount(status?.totalMembers)}
                    </p>
                  </div>

                  <div className="px-2.5 sm:px-4 py-2 text-center md:min-w-[74px] border-s border-[#5865F2]/20">
                    <p className="text-[10px] font-medium text-[#A19E95] leading-none whitespace-nowrap">
                      {isAr ? 'أونلاين' : 'Online'}
                    </p>
                    <p className="text-sm sm:text-base font-bold text-[#5FD089] tabular-nums leading-tight mt-1">
                      {formatCount(status?.onlineMembers)}
                    </p>
                  </div>

                  <div className="px-2.5 sm:px-4 py-2 text-center md:min-w-[74px] border-s border-[#5865F2]/20">
                    <p className="text-[10px] font-medium text-[#A19E95] leading-none whitespace-nowrap">
                      {isAr ? 'أوفلاين' : 'Offline'}
                    </p>
                    <p className="text-sm sm:text-base font-bold text-[#A19E95] tabular-nums leading-tight mt-1">
                      {formatCount(status?.offlineMembers)}
                    </p>
                  </div>
                </div>

                {/* Bots Group */}
                <div className="grid grid-cols-2 md:flex md:items-center rounded-lg border border-[#5865F2]/25 bg-[#5865F2]/[0.07] overflow-hidden w-full sm:w-auto">
                  <div className="px-2.5 sm:px-4 py-2 text-center md:min-w-[84px]">
                    <p className="text-[10px] font-medium text-[#C7CEFF] leading-none whitespace-nowrap inline-flex items-center justify-center gap-1">
                      <Bot className="w-2.5 h-2.5 text-[#7984F5] shrink-0" />
                      {isAr ? 'بوت أونلاين' : 'Bots On'}
                    </p>
                    <p className="text-sm sm:text-base font-bold text-[#5FD089] tabular-nums leading-tight mt-1">
                      {formatCount(status?.onlineBots)}
                    </p>
                  </div>

                  <div className="px-2.5 sm:px-4 py-2 text-center md:min-w-[84px] border-s border-[#5865F2]/20">
                    <p className="text-[10px] font-medium text-[#A6B0FA]/90 leading-none whitespace-nowrap inline-flex items-center justify-center gap-1">
                      <Bot className="w-2.5 h-2.5 text-[#A19E95] shrink-0" />
                      {isAr ? 'بوت أوفلاين' : 'Bots Off'}
                    </p>
                    <p className="text-sm sm:text-base font-bold text-[#A19E95] tabular-nums leading-tight mt-1">
                      {formatCount(status?.offlineBots)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 shrink-0">
                {canConfigure &&
                  onOpenSettings &&
                  (status?.status === 'unconfigured' ||
                    status?.status === 'offline' ||
                    status?.botsStatus === 'needs_bot') && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E89B2D]/40 bg-[#E89B2D]/10 hover:bg-[#E89B2D]/20 text-[11px] font-semibold text-[#F2AE4B] transition-colors whitespace-nowrap"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      {isAr ? 'إعداد' : 'Setup'}
                    </button>
                  )}
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading}
                  aria-label={isAr ? 'تحديث حالة السيرفر' : 'Refresh server status'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#5865F2]/25 bg-[#0B0C0E]/55 hover:border-[#7984F5] text-[#C7CEFF] hover:text-white disabled:opacity-50 transition-colors shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {status?.serverIconUrl ? (
            <img
              src={status.serverIconUrl}
              alt={serverTitle}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover border border-[#272930] shrink-0"
            />
          ) : (
            <span className="w-11 h-11 rounded-xl bg-[#1B1D21] border border-[#272930] flex items-center justify-center shrink-0">
              <Server className="w-5 h-5 text-[#E89B2D]" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-[#F4F1EA] truncate">{serverTitle}</h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${badge.cls}`}
              >
                <span className={`w-2 h-2 rounded-full ${badge.dot}`} />
                {badge.label}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#5865F2]/30 bg-[#5865F2]/10 text-[11px] font-medium text-[#A6B0FA] whitespace-nowrap">
                <Lock className="w-3 h-3" />
                {isAr ? 'ظاهر للمسؤولين فقط' : 'Staff only'}
              </span>
            </div>
            <p className="text-xs text-[#A19E95] mt-1">
              {status?.status === 'online'
                ? isAr
                  ? `آخر تحديث: ${new Date(status.checkedAtMs).toLocaleTimeString('ar-EG', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })} · المصدر: ${status.source === 'bot' ? 'بوت Discord' : 'رابط الدعوة'}`
                  : `Last updated: ${new Date(status.checkedAtMs).toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })} · Source: ${status.source === 'bot' ? 'Discord Bot' : 'Invite link'}`
                : status?.status === 'unconfigured'
                  ? unconfiguredHint
                  : status?.status === 'offline'
                    ? offlineHint
                    : isAr
                      ? 'جاري قراءة حالة سيرفر Discord...'
                      : 'Fetching live Discord server status...'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canConfigure &&
            onOpenSettings &&
            (status?.status === 'unconfigured' || status?.status === 'offline') && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E89B2D] hover:bg-[#F2AE4B] text-[#0B0C0E] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" />
                {isAr ? 'إعدادات الديسكورد' : 'Discord Settings'}
              </button>
            )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#272930] bg-[#1B1D21] hover:border-[#E89B2D] text-xs font-medium text-[#F4F1EA] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isAr ? 'تحديث' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="rounded-lg border border-[#272930] bg-[#1B1D21]/60 p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#A19E95]">
            <Server className="w-3.5 h-3.5" />
            <span>{isAr ? 'حالة السيرفر' : 'Server Status'}</span>
          </div>
          <p
            className={`text-lg font-bold mt-2 ${
              status?.status === 'online'
                ? 'text-[#5FD089]'
                : status?.status === 'offline'
                  ? 'text-[#F2827D]'
                  : 'text-[#F2AE4B]'
            }`}
          >
            {badge.label}
          </p>
        </div>

        <div className="rounded-lg border border-[#272930] bg-[#1B1D21]/60 p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#A19E95]">
            <Users className="w-3.5 h-3.5" />
            <span>{isAr ? 'إجمالي الأعضاء' : 'Total Members'}</span>
          </div>
          <p className="text-2xl font-bold text-[#F4F1EA] mt-1.5 tabular-nums">
            {formatCount(status?.totalMembers)}
          </p>
        </div>

        <div className="rounded-lg border border-[#272930] bg-[#1B1D21]/60 p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#A19E95]">
            <Wifi className="w-3.5 h-3.5 text-[#4ADE80]" />
            <span>{isAr ? 'أونلاين' : 'Online'}</span>
          </div>
          <p className="text-2xl font-bold text-[#5FD089] mt-1.5 tabular-nums">
            {formatCount(status?.onlineMembers)}
          </p>
        </div>

        <div className="rounded-lg border border-[#272930] bg-[#1B1D21]/60 p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#A19E95]">
            <WifiOff className="w-3.5 h-3.5 text-[#7D7B74]" />
            <span>{isAr ? 'أوفلاين' : 'Offline'}</span>
          </div>
          <p className="text-2xl font-bold text-[#A19E95] mt-1.5 tabular-nums">
            {formatCount(status?.offlineMembers)}
          </p>
        </div>

        <div className="rounded-lg border border-[#5865F2]/25 bg-[#5865F2]/[0.06] p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#C7CEFF]">
            <Bot className="w-3.5 h-3.5 text-[#7984F5]" />
            <span>{isAr ? 'بوتات أونلاين' : 'Bots Online'}</span>
          </div>
          <p className="text-2xl font-bold text-[#5FD089] mt-1.5 tabular-nums">
            {formatCount(status?.onlineBots)}
          </p>
        </div>

        <div className="rounded-lg border border-[#5865F2]/25 bg-[#5865F2]/[0.06] p-4">
          <div className="flex items-center gap-1.5 text-xs text-[#A6B0FA]/90">
            <Bot className="w-3.5 h-3.5 text-[#7D7B74]" />
            <span>{isAr ? 'بوتات أوفلاين' : 'Bots Offline'}</span>
          </div>
          <p className="text-2xl font-bold text-[#A19E95] mt-1.5 tabular-nums">
            {formatCount(status?.offlineBots)}
          </p>
        </div>
      </div>
      {botsHint && (
        <p className="text-xs text-[#A6B0FA]/85 leading-relaxed">
          {botsHint}
        </p>
      )}
    </div>
  );
}
