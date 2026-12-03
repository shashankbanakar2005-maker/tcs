const STATUS_STYLES = {
  Healthy:
    'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25',
  Low:
    'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25',
  Completed:
    'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25',
  Attention:
    'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25',
  Warning:
    'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25',
  Medium:
    'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25',
  Scheduled:
    'bg-cyan-500/12 text-cyan-700 ring-cyan-500/25 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/25',
  High:
    'bg-orange-500/12 text-orange-700 ring-orange-500/25 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-400/25',
  Critical:
    'bg-rose-500/12 text-rose-700 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25',
  Urgent:
    'bg-rose-500/12 text-rose-700 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/25',
  Pending:
    'bg-slate-500/12 text-slate-700 ring-slate-500/25 dark:bg-slate-500/20 dark:text-slate-300 dark:ring-slate-400/25',
};

const DOT_COLORS = {
  Healthy: 'bg-emerald-500',
  Low: 'bg-emerald-500',
  Completed: 'bg-emerald-500',
  Attention: 'bg-amber-500',
  Warning: 'bg-amber-500',
  Medium: 'bg-amber-500',
  Scheduled: 'bg-cyan-500',
  High: 'bg-orange-500',
  Critical: 'bg-rose-500 animate-pulse',
  Urgent: 'bg-rose-500 animate-pulse',
  Pending: 'bg-slate-400',
};

export default function StatusBadge({ label, showDot = true }) {
  const style = STATUS_STYLES[label] || STATUS_STYLES.Pending;
  const dot = DOT_COLORS[label] || 'bg-slate-400';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${style}`}
    >
      {showDot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      {label}
    </span>
  );
}
