import { AlertTriangle, ArrowRight, CheckCircle2, SearchCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import StatusBadge from '../components/StatusBadge';
import TransparencyBanner from '../components/TransparencyBanner';
import { useTelemetry } from '../context/TelemetryContext';
import { useTheme } from '../context/ThemeContext';
import { SAMPLE_ROOT_CAUSES } from '../data/sampleData';
import { computeRuleScreening } from '../utils/telemetryAnalysis';

export default function RootCauseAnalysisPage() {
  const { machines, latestMlPrediction, predictionHistory } = useTelemetry();
  const { isDark } = useTheme();

  const defaultMachine =
    machines.find((m) => m.status === 'Critical') ||
    machines.find((m) => m.status === 'Attention') ||
    machines[0];
  const [selectedId, setSelectedId] = useState(defaultMachine?.id || '');

  const machine = useMemo(
    () => machines.find((m) => m.id === selectedId) || machines[0],
    [machines, selectedId]
  );

  const mlRecordForMachine = useMemo(() => {
    if (latestMlPrediction?.machineId === machine?.id && latestMlPrediction?.rootCauseAnalysis?.probable_causes) {
      return latestMlPrediction;
    }
    return predictionHistory.find(
      (p) => p.machineId === machine?.id && p.rootCauseAnalysis?.probable_causes
    ) || latestMlPrediction;
  }, [machine, latestMlPrediction, predictionHistory]);

  // Use detailed engineering RCA baseline if available, otherwise dynamically synthesize
  // transparent threshold-based diagnostics from actual sensor values.
  const analysis = useMemo(() => {
    if (!machine) return null;
    if (SAMPLE_ROOT_CAUSES[machine.id]) {
      return {
        ...SAMPLE_ROOT_CAUSES[machine.id],
        isDynamicFallback: false,
      };
    }

    const screening = computeRuleScreening(machine);
    const t = machine.thresholds;
    const abnormalSensors = [
      {
        sensor: 'Temperature (°C)',
        measured: machine.temperature,
        normalMin: 45,
        normalMax: t.tempWarn,
        unit: '°C',
        deviation:
          machine.temperature >= t.tempWarn
            ? `+${(((machine.temperature - t.tempWarn) / t.tempWarn) * 100).toFixed(1)}% above warn`
            : 'Within normal band',
      },
      {
        sensor: 'Vibration (mm/s)',
        measured: machine.vibration,
        normalMin: 0.8,
        normalMax: t.vibWarn,
        unit: 'mm/s',
        deviation:
          machine.vibration >= t.vibWarn
            ? `+${(((machine.vibration - t.vibWarn) / t.vibWarn) * 100).toFixed(1)}% above warn`
            : 'Within normal band',
      },
      {
        sensor: 'Pressure (bar)',
        measured: machine.pressure,
        normalMin: t.pressMin,
        normalMax: t.pressMax,
        unit: 'bar',
        deviation:
          machine.pressure < t.pressMin || machine.pressure > t.pressMax
            ? 'Outside safe pressure band'
            : 'Within normal band',
      },
    ];

    return {
      isDynamicFallback: true,
      summary:
        screening.issues.length > 0
          ? `Threshold deviations observed across ${screening.issues.length} monitored parameter(s).`
          : 'All monitored sensor parameters are operating inside normal engineering thresholds.',
      primaryHypothesis:
        screening.issues.length > 0
          ? 'Rule-based exceedance detected — inspect mechanical & thermal subsystems.'
          : 'No fault signature detected in current telemetry.',
      explanation:
        screening.issues.length > 0
          ? `Sensor screening flagged: ${screening.issues.join('; ')}. Connect FastAPI ML diagnostics for deeper spectral and historical correlation.`
          : `${machine.name} is running steadily at ${machine.temperature} °C, ${machine.vibration} mm/s vibration, and ${machine.pressure} bar.`,
      possibleReasons:
        screening.issues.length > 0
          ? screening.issues.map((issue) => ({
              reason: issue,
              likelihood: machine.status === 'Critical' ? 'High' : 'Medium',
              indicator: 'Threshold exceedance',
            }))
          : [
              {
                reason: 'Nominal operating regime — no abnormal wear pattern flagged',
                likelihood: 'Low',
                indicator: 'All sensors normal',
              },
            ],
      abnormalSensors,
    };
  }, [machine]);

  const chartData = useMemo(() => {
    if (!analysis) return [];
    return analysis.abnormalSensors.map((s) => ({
      name: s.sensor.split(' ')[0],
      Measured: Number(((s.measured / Math.max(s.normalMax, 1)) * 100).toFixed(1)),
      UpperLimit: 100,
    }));
  }, [analysis]);

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  if (!machine || !analysis) return null;

  return (
    <div className="space-y-6">
      <TransparencyBanner
        title="Diagnostic Root Cause Explanations (Engineering Baseline & Threshold Checks)"
        message="Root cause hypotheses below reflect sample engineering diagnostics and deterministic sensor-limit comparisons. Automated ML feature-attribution explanations (SHAP / spectral diagnostics) will activate once the FastAPI backend is connected."
      />

      {/* Asset Selector Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
            <SearchCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {machine.name}
              </h2>
              <StatusBadge label={machine.status} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {machine.id} · {machine.location}
            </p>
          </div>
        </div>

        <select
          value={machine.id}
          onChange={(e) => setSelectedId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          aria-label="Select machine for root cause analysis"
        >
          {machines.map((m) => (
            <option key={m.id} value={m.id}>
              [{m.status}] {m.id} — {m.name}
            </option>
          ))}
        </select>
      </div>

      {/* Trained ML Root Cause Attribution (Probable vs Confirmed Causes) */}
      {mlRecordForMachine?.rootCauseAnalysis && (
        <section className="rounded-2xl border border-cyan-500/30 bg-white p-5 shadow-xs dark:bg-[#0f172a]">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                AI4I ML Root Cause Attribution ({mlRecordForMachine.machineId} · {mlRecordForMachine.failureMode})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mlRecordForMachine.rootCauseAnalysis.confirmation_status}
              </p>
            </div>
            <StatusBadge label={mlRecordForMachine.riskLevel} />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold tracking-wider text-amber-600 uppercase dark:text-amber-400">
                Probable Causes (ML &amp; Statistical Inference)
              </h4>
              {mlRecordForMachine.rootCauseAnalysis.probable_causes?.length > 0 ? (
                mlRecordForMachine.rootCauseAnalysis.probable_causes.map((c, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <p className="font-medium text-slate-900 dark:text-white">{c.factor}</p>
                    <p className="font-mono-tabular mt-1 text-[11px] text-slate-500">
                      Status: {c.cause_status} · Importance: {c.model_importance}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">No abnormal contributing factors inferred.</p>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold tracking-wider text-emerald-600 uppercase dark:text-emerald-400">
                Confirmed Causes (Verified by Physical Inspection)
              </h4>
              <div className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  0 Confirmed Physical Causes Recorded
                </p>
                <p className="mt-1 leading-relaxed">
                  Machine learning feature importances and Isolation Forest anomalies highlight probable failure mechanisms, not confirmed physical defects. Confirm findings via technician inspection before closing work orders.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Explanation & Normalized Deviation Chart */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-7 dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div>
            <span className="text-[11px] font-semibold tracking-wider text-cyan-600 uppercase dark:text-cyan-400">
              Detected Problem Summary
            </span>
            <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
              {analysis.summary}
            </h3>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/70">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Primary Diagnostic Hypothesis
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
              {analysis.primaryHypothesis}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {analysis.explanation}
            </p>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              Possible Failure Reasons
            </h4>
            <div className="space-y-2.5">
              {analysis.possibleReasons.map((item, idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800"
                >
                  <div className="flex items-start gap-2.5">
                    {machine.status === 'Healthy' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    )}
                    <div>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        {item.reason}
                      </p>
                      <p className="font-mono-tabular mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Evidence: {item.indicator}
                      </p>
                    </div>
                  </div>
                  <StatusBadge label={item.likelihood} showDot={false} />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Abnormal Sensor Comparison */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-5 dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Abnormal Sensor Readings vs. Limit
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Measured reading normalized as % of upper safe operating bound (100% = limit)
            </p>

            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: tickColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="Measured" fill="#06b6d4" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="UpperLimit" name="Safe Ceiling (100%)" fill="#64748b" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 space-y-2">
              {analysis.abnormalSensors.map((s) => (
                <div
                  key={s.sensor}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-slate-900/70"
                >
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">{s.sensor}</p>
                    <p className="font-mono-tabular text-[11px] text-slate-500">
                      Normal: {s.normalMin} – {s.normalMax} {s.unit}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {s.measured} {s.unit}
                    </p>
                    <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      {s.deviation}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Link
            to="/maintenance"
            className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cyan-500"
          >
            View Recommended Maintenance Actions <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
