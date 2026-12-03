export default function StatCard({ title, value, subtitle, icon: Icon, accent = 'cyan' }) {
  const accentMap = {
    cyan: {
      iconBg: 'bg-cyan-500/12 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400',
      border: 'hover:border-cyan-500/40',
    },
    emerald: {
      iconBg: 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
      border: 'hover:border-emerald-500/40',
    },
    amber: {
      iconBg: 'bg-amber-500/12 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
      border: 'hover:border-amber-500/40',
    },
    rose: {
      iconBg: 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
      border: 'hover:border-rose-500/40',
    },
  };

  const styles = accentMap[accent] || accentMap.cyan;

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800/90 dark:bg-[#0f172a] ${styles.border}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            {title}
          </p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        {Icon && (
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${styles.iconBg}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
