interface AdminSkeletonProps {
  variant: 'overview' | 'table' | 'form' | 'discord';
  rows?: number;
}

export function AdminSkeleton({ variant, rows = 6 }: AdminSkeletonProps) {
  if (variant === 'overview') {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        {/* ServerStatusCard placeholder */}
        <div className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-5 animate-pulse">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#1B1D21]" />
              <div className="space-y-2">
                <div className="h-4 w-40 rounded bg-[#1B1D21]" />
                <div className="h-3 w-56 rounded bg-[#1B1D21]" />
              </div>
            </div>
            <div className="h-9 w-24 rounded-lg bg-[#1B1D21]" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-24 rounded-lg border border-[#272930] bg-[#1B1D21]/60" />
            ))}
          </div>
        </div>

        {/* 6 KPI cards */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-[#272930] bg-[#141518] p-5 space-y-3">
              <div className="h-3 w-24 rounded bg-[#1B1D21]" />
              <div className="h-8 w-20 rounded bg-[#1B1D21]" />
            </div>
          ))}
        </div>

        {/* Chart placeholder */}
        <div className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-6 animate-pulse">
          <div className="flex items-center justify-between gap-4">
            <div className="h-5 w-48 rounded bg-[#1B1D21]" />
            <div className="h-9 w-48 rounded-lg bg-[#1B1D21]" />
          </div>
          <div className="h-72 rounded-lg bg-[#1B1D21]/50" />
        </div>
      </div>
    );
  }

  if (variant === 'form') {
    return (
      <div className="space-y-6 animate-pulse" aria-busy="true" aria-live="polite">
        {Array.from({ length: 3 }).map((_, cardIdx) => (
          <div key={cardIdx} className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-4">
            <div className="h-5 w-44 rounded bg-[#1B1D21]" />
            <div className="grid sm:grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((__, i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-28 rounded bg-[#1B1D21]" />
                  <div className="h-10 w-full rounded-lg bg-[#1B1D21]" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'discord') {
    return (
      <div className="space-y-6 animate-pulse" aria-busy="true" aria-live="polite">
        <div className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-4">
          <div className="h-5 w-44 rounded bg-[#1B1D21]" />
          <div className="h-16 w-full rounded-lg bg-[#1B1D21]/70" />
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-9 rounded-lg bg-[#1B1D21]" />
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-[#272930] bg-[#141518] p-6 space-y-4">
          <div className="h-5 w-52 rounded bg-[#1B1D21]" />
          <div className="grid sm:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 rounded-lg bg-[#1B1D21]" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#272930] bg-[#141518] overflow-hidden animate-pulse" aria-busy="true" aria-live="polite">
      <div className="px-4 py-3 border-b border-[#272930] flex items-center gap-6">
        <div className="h-3 w-28 rounded bg-[#1B1D21]" />
        <div className="h-3 w-20 rounded bg-[#1B1D21]" />
        <div className="h-3 w-16 rounded bg-[#1B1D21] hidden sm:block" />
        <div className="h-3 w-16 rounded bg-[#1B1D21] ms-auto" />
      </div>
      <div className="divide-y divide-[#272930]">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-4 w-48 max-w-[70%] rounded bg-[#1B1D21]" />
              <div className="h-3 w-32 rounded bg-[#1B1D21]/70" />
            </div>
            <div className="h-4 w-20 rounded bg-[#1B1D21] hidden sm:block" />
            <div className="h-4 w-16 rounded bg-[#1B1D21]" />
          </div>
        ))}
      </div>
    </div>
  );
}
