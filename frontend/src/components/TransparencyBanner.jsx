import { Info } from 'lucide-react';

export default function TransparencyBanner({ title, message }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/8 px-4 py-3.5 text-sm text-slate-700 dark:border-cyan-400/20 dark:bg-cyan-500/10 dark:text-slate-200">
      <Info className="mt-0.5 h-4.5 w-4.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
      <div>
        <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {message}
        </p>
      </div>
    </div>
  );
}
