import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import SensorTrendChart from '../components/SensorTrendChart';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { useTelemetry } from '../context/TelemetryContext';
import { useTheme } from '../context/ThemeContext';

const METRICS = [
  { key: 'temperature', label: 'Temperature (°C)' },
  { key: 'vibration', label: 'Vibration (mm/s)' },
  { key: 'pressure', label: 'Pressure (bar)' },
  { key: 'rotationalSpeed', label: 'Speed (RPM)' },
];

export default function DashboardPage() {
  const { machines, alerts, fleetStats } = useTelemetry();
  const { isDark } = useTheme();

  const defaultFocusMachine =
    machines.find((m) => m.status === 'Critical') || machines[0];
  const [selectedMachineId, setSelectedMachineId] = useState(defaultFocusMachine?.id || '');
  const [selectedMetric, setSelectedMetric] = useState('temperature');

  const activeMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) || machines[0],
    [machines, selectedMachineId]
  );

  const healthChartData = useMemo(
    () => [
      { name: 'Healthy', value: fleetStats.healthy, color: '#10b981' },
      { name: 'Attention', value: fleetStats.attention, color: '#f59e0b' },
      { name: 'Critical', value: fleetStats.critical, color: '#f43f5e' },
    ],
    [fleetStats]
  );

  const healthyPct = fleetStats.total
    ? Math.round((fleetStats.healthy / fleetStats.total) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* KPI Stat Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Machines"
          value={fleetStats.total}
          subtitle="Active industrial assets"
          icon={Cpu}
          accent="cyan"
        />
        <StatCard
          title="Healthy Machines"
          value={fleetStats.healthy}
          subtitle={`${healthyPct}% within normal bands`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          title="Requiring Attention"
          value={fleetStats.attention}
          subtitle="Warning thresholds crossed"
          icon={AlertTriangle}
          accent="amber"
        />
        <StatCard
          title="Critical Machines"
          value={fleetStats.critical}
          subtitle="Immediate inspection advised"
          icon={AlertOctagon}
          accent="rose"
        />
      </section>

      {/* Middle Row: Health Overview + Sensor Monitoring Chart */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Machine Health Overview */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-4 dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Machine Health Overview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fleet distribution by condition state
              </p>
            </div>
            <Link
              to="/monitoring"
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-600 hover:text-cyan-500 dark:text-cyan-400"
            >
              View fleet <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="relative mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={healthChartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={58}
                  outerRadius={84}
                  paddingAngle={4}
                  stroke="none"
                >
                  {healthChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#cbd5e1',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                    color: isDark ? '#f8fafc' : '#0f172a',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                {healthyPct}%
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Fleet Healthy
              </span>
            </div>
          </div>

          <div className="mt-3 space-y-2.5">
            {healthChartData.map((item) => {
              const pct = fleetStats.total
                ? Math.round((item.value / fleetStats.total) * 100)
                : 0;
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                      {item.value} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sensor Monitoring Charts */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-8 dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                <Activity className="h-4.5 w-4.5 text-cyan-500" />
                Sensor Monitoring Trends
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                24-hour telemetry profile with threshold reference limit
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeMachine?.id || ''}
                onChange={(e) => setSelectedMachineId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                aria-label="Select machine for sensor chart"
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} — {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Metric Selector Tabs */}
          <div className="mt-4 flex flex-wrap gap-2">
            {METRICS.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedMetric(m.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  selectedMetric === m.key
                    ? 'bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/30 dark:text-cyan-300'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="mt-4">
            <SensorTrendChart machine={activeMachine} metric={selectedMetric} height={265} />
          </div>
        </div>
      </section>

      {/* Bottom Row: Recent Alerts */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent Threshold &amp; Condition Alerts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest sensor deviations detected from sample / uploaded telemetry
            </p>
          </div>
          <Link
            to="/root-cause"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-600 hover:text-cyan-500 dark:text-cyan-400"
          >
            Inspect root causes <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {alerts.slice(0, 6).map((alert) => (
            <div
              key={alert.id}
              className="flex flex-col gap-2 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge label={alert.severity} />
                  <span className="font-mono-tabular text-xs font-semibold text-slate-900 dark:text-white">
                    {alert.machineId}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {alert.machineName}
                  </span>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300">{alert.message}</p>
              </div>
              <div className="flex shrink-0 flex-row items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-1">
                <span className="font-mono-tabular rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {alert.reading}
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {alert.timestamp}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
