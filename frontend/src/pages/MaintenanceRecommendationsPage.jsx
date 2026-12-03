import { CalendarClock, CheckCircle2, ClipboardList, ShieldCheck, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import StatusBadge from '../components/StatusBadge';
import { useTelemetry } from '../context/TelemetryContext';
import { PREVENTIVE_SUGGESTIONS } from '../data/sampleData';

const PRIORITIES = ['All', 'Urgent', 'High', 'Medium', 'Low'];

export default function MaintenanceRecommendationsPage() {
  const { maintenanceActions, updateMaintenanceStatus, latestMlPrediction } = useTelemetry();
  const [priorityFilter, setPriorityFilter] = useState('All');

  const filteredActions = useMemo(() => {
    if (priorityFilter === 'All') return maintenanceActions;
    return maintenanceActions.filter((a) => a.priority === priorityFilter);
  }, [maintenanceActions, priorityFilter]);

  const counts = useMemo(
    () => ({
      urgent: maintenanceActions.filter((a) => a.priority === 'Urgent').length,
      pending: maintenanceActions.filter((a) => a.status === 'Pending').length,
      scheduled: maintenanceActions.filter((a) => a.status === 'Scheduled').length,
      completed: maintenanceActions.filter((a) => a.status === 'Completed').length,
    }),
    [maintenanceActions]
  );

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <p className="text-xs font-semibold text-slate-500 uppercase">Urgent Tasks</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {counts.urgent}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <p className="text-xs font-semibold text-slate-500 uppercase">Pending Action</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {counts.pending}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <p className="text-xs font-semibold text-slate-500 uppercase">Scheduled</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-cyan-600 dark:text-cyan-400">
            {counts.scheduled}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <p className="text-xs font-semibold text-slate-500 uppercase">Completed</p>
          <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {counts.completed}
          </p>
        </div>
      </section>

      {/* Live ML-Generated Maintenance Recommendations */}
      {latestMlPrediction?.maintenanceRecommendations?.length > 0 && (
        <section className="rounded-2xl border border-cyan-500/30 bg-white p-5 shadow-xs dark:bg-[#0f172a]">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                ML-Generated Maintenance Recommendations ({latestMlPrediction.machineId})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Generated from {latestMlPrediction.failureMode} ({latestMlPrediction.probability}% failure probability)
              </p>
            </div>
            <StatusBadge label={latestMlPrediction.riskLevel} />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {latestMlPrediction.maintenanceRecommendations.map((rec, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {rec.title}
                  </span>
                  <StatusBadge label={rec.priority} />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {rec.recommended_action}
                </p>
                <p className="mt-2 text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                  Preventive: {rec.preventive_suggestion}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recommended Maintenance Actions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
              <Wrench className="h-4.5 w-4.5 text-cyan-500" />
              Recommended Maintenance Actions
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Prioritized work orders derived from sensor diagnostics and engineering baselines
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRIORITIES.map((prio) => (
              <button
                key={prio}
                type="button"
                onClick={() => setPriorityFilter(prio)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  priorityFilter === prio
                    ? 'bg-cyan-500 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {prio}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {filteredActions.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 transition hover:border-cyan-500/40 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                    {item.id}
                  </span>
                  <StatusBadge label={item.priority} />
                  <StatusBadge label={item.status} showDot={false} />
                  <span className="font-mono-tabular text-xs font-bold text-cyan-700 dark:text-cyan-300">
                    {item.machineId}
                  </span>
                  <span className="text-xs text-slate-500">{item.machineName}</span>
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {item.action}
                </p>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    <strong className="text-slate-700 dark:text-slate-300">Parts:</strong>{' '}
                    {item.partsRequired}
                  </span>
                  <span>
                    <strong className="text-slate-700 dark:text-slate-300">Est. Downtime:</strong>{' '}
                    {item.estimatedDowntime}
                  </span>
                  <span>
                    <strong className="text-slate-700 dark:text-slate-300">Window:</strong>{' '}
                    {item.dueWindow}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <label className="sr-only" htmlFor={`status-${item.id}`}>
                  Update status for {item.id}
                </label>
                <select
                  id={`status-${item.id}`}
                  value={item.status}
                  onChange={(e) => updateMaintenanceStatus(item.id, e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="Pending">Pending</option>
                  <option value="Scheduled">Scheduled</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Preventive Maintenance Suggestions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="mb-4 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-500" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Preventive Maintenance Suggestions
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Proactive reliability practices to reduce unplanned downtime across plant lines
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {PREVENTIVE_SUGGESTIONS.map((sug) => (
            <div
              key={sug.category}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                  <ClipboardList className="h-4 w-4 text-cyan-500" />
                  {sug.category}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                  <CalendarClock className="h-3 w-3" />
                  {sug.cadence}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {sug.recommendation}
              </p>
              <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Scope: {sug.applicableAssets}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
