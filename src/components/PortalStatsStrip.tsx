import type { Language } from '../types/portal';

interface PortalStatsStripProps {
  lang: Language;
  loading: boolean;
  totalEntries: number | null;
  commandsCount: number | null;
  objectsAndAssetsCount: number | null;
  sectionsCount: number | null;
}

export function PortalStatsStrip({
  lang,
  loading,
  totalEntries,
  commandsCount,
  objectsAndAssetsCount,
  sectionsCount,
}: PortalStatsStripProps) {
  const stats = [
    {
      label: lang === 'ar' ? 'إجمالي المراجع' : 'Total References',
      value: totalEntries,
      accent: true,
    },
    {
      label: lang === 'ar' ? 'الأوامر والقوانين' : 'Commands & Rules',
      value: commandsCount,
      accent: false,
    },
    {
      label: lang === 'ar' ? 'الأبجكتات والملفات' : 'Objects & Assets',
      value: objectsAndAssetsCount,
      accent: false,
    },
    {
      label: lang === 'ar' ? 'الأقسام النشطة' : 'Active Sections',
      value: sectionsCount,
      accent: false,
    },
  ];

  return (
    <section
      aria-label={lang === 'ar' ? 'إحصائيات الدليل' : 'Portal statistics'}
      className="border-b border-[#272930] bg-[#141518]/65"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 lg:grid-cols-4">
          {stats.map((stat, idx) => (
            <div
              key={stat.label}
              className={`py-4 sm:py-5 px-4 sm:px-6 ${
                idx % 2 === 1 ? 'border-s border-[#272930]/80' : ''
              } ${
                idx >= 2 ? 'border-t lg:border-t-0 lg:border-s border-[#272930]/80' : ''
              }`}
            >
              <p className="text-xs font-medium text-[#A19E95] truncate">{stat.label}</p>
              {loading || stat.value === null ? (
                <div
                  className="mt-2 h-8 w-24 rounded-md bg-[#272930]/70 animate-pulse"
                  aria-hidden="true"
                />
              ) : (
                <p
                  className={`mt-1 font-display-gta text-2xl sm:text-3xl font-extrabold tabular-nums text-start ${
                    stat.accent ? 'text-[#E89B2D]' : 'text-[#F4F1EA]'
                  }`}
                >
                  <span dir="ltr" className="inline-block">
                    {stat.value.toLocaleString('en-US')}
                  </span>
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
