import { Activity, BrainCircuit, CheckCircle2, Cpu, ShieldAlert, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import StatusBadge from '../components/StatusBadge';
import TransparencyBanner from '../components/TransparencyBanner';
import { useTelemetry } from '../context/TelemetryContext';
import { useTheme } from '../context/ThemeContext';
import { computeRuleScreening } from '../utils/telemetryAnalysis';

const RISK_COLORS = {
  Critical: '#f43f5e',
  High: '#f97316',
  Medium: '#f59e0b',
  Low: '#10b981',
};

export default function AIPredictionsPage() {
  const {
    machines,
    predictionHistory,
    modelMetrics,
    latestMlPrediction,
    backendStatus,
    triggerPredictionScreening,
  } = useTelemetry();
  const { isDark } = useTheme();
  const [riskFilter, setRiskFilter] = useState('All');
  const [runningPredict, setRunningPredict] = useState(false);
  const [predictError, setPredictError] = useState('');

  // Interactive AI4I 2020 ML feature inputs
  const [sensorForm, setSensorForm] = useState({
    machine_id: machines[0]?.id || 'CNC-MTR-01',
    air_temperature: '298.5',
    process_temperature: '308.8',
    rotational_speed: '1540',
    torque: '40.2',
    tool_wear: '85',
  });

  const applyPreset = (preset) => {
    if (preset === 'nominal') {
      setSensorForm((prev) => ({
        ...prev,
        air_temperature: '298.4',
        process_temperature: '308.9',
        rotational_speed: '1550',
        torque: '38.5',
        tool_wear: '65',
      }));
    } else if (preset === 'hdf_fault') {
      setSensorForm((prev) => ({
        ...prev,
        air_temperature: '303.2',
        process_temperature: '310.8',
        rotational_speed: '1290',
        torque: '58.4',
        tool_wear: '195',
      }));
    } else if (preset === 'osf_fault') {
      setSensorForm((prev) => ({
        ...prev,
        air_temperature: '300.4',
        process_temperature: '310.1',
        rotational_speed: '1240',
        torque: '69.8',
        tool_wear: '225',
      }));
    }
  };

  const handleRunMlPrediction = async (e) => {
    e.preventDefault();
    setRunningPredict(true);
    setPredictError('');
    try {
      const payload = {
        machine_id: sensorForm.machine_id || undefined,
        air_temperature: Number(sensorForm.air_temperature),
        process_temperature: Number(sensorForm.process_temperature),
        rotational_speed: Number(sensorForm.rotational_speed),
        torque: Number(sensorForm.torque),
        tool_wear: Number(sensorForm.tool_wear),
      };
      const res = await triggerPredictionScreening(payload);
      if (res?.mode !== 'backend') {
        setPredictError(
          'FastAPI backend is offline. Start the FastAPI server and MongoDB to execute live Random Forest & Isolation Forest inference.'
        );
      }
    } catch (err) {
      setPredictError(err?.message || 'ML inference failed.');
    } finally {
      setRunningPredict(false);
    }
  };

  const assetAssessments = useMemo(() => {
    return machines
      .map((machine) => {
        const screening = computeRuleScreening(machine);
        const latestPred = predictionHistory.find((p) => p.machineId === machine.id);
        return {
          machineId: machine.id,
          machineName: machine.name,
          failurePrediction:
            latestPred?.failureMode ||
            (screening.issues.length > 0
              ? 'Threshold Exceedance (Run ML Inference)'
              : 'Within Nominal Thresholds'),
          probability: latestPred ? latestPred.probability : screening.ruleScore,
          riskLevel: latestPred?.riskLevel || screening.riskLevel,
          source: latestPred?.source || 'Local Threshold Screening',
          issues: latestPred?.issues?.length ? latestPred.issues : screening.issues,
        };
      })
      .sort((a, b) => b.probability - a.probability);
  }, [machines, predictionHistory]);

  const filteredAssessments = useMemo(() => {
    if (riskFilter === 'All') return assetAssessments;
    return assetAssessments.filter((a) => a.riskLevel === riskFilter);
  }, [assetAssessments, riskFilter]);

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const clfMetrics = modelMetrics?.failure_classifier_metrics;
  const isoMetrics = modelMetrics?.anomaly_detector_metrics;

  return (
    <div className="space-y-6">
      <TransparencyBanner
        title={
          backendStatus === 'connected'
            ? 'Connected to Trained AI4I 2020 ML Models (Random Forest + Isolation Forest)'
            : 'Backend Offline — Local Threshold Fallback Mode'
        }
        message={
          backendStatus === 'connected'
            ? 'Predictions below are computed by scikit-learn RandomForestClassifier and IsolationForest pipelines trained on the UCI AI4I 2020 Predictive Maintenance Dataset (no hardcoded or random values). Root cause factors are probabilistic model inferences and still require physical verification.'
            : 'FastAPI backend is currently unreachable. Showing local sample/threshold screening until FastAPI + MongoDB are running.'
        }
      />

      {/* Interactive Live ML Inference Panel + Model Result */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form
          onSubmit={handleRunMlPrediction}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-6 dark:border-slate-800/90 dark:bg-[#0f172a]"
        >
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
                <BrainCircuit className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Run AI4I 2020 ML Failure &amp; Anomaly Inference
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Random Forest Classifier + Isolation Forest Detector
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset('nominal')}
                className="rounded-lg bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
              >
                Healthy Preset
              </button>
              <button
                type="button"
                onClick={() => applyPreset('hdf_fault')}
                className="rounded-lg bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
              >
                Heat Stress Preset
              </button>
              <button
                type="button"
                onClick={() => applyPreset('osf_fault')}
                className="rounded-lg bg-rose-500/12 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
              >
                Overstrain Preset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Target Machine Asset
              </label>
              <select
                value={sensorForm.machine_id}
                onChange={(e) => setSensorForm((p) => ({ ...p, machine_id: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} — {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Air Temperature [K]
              </label>
              <input
                type="number"
                step="0.1"
                required
                value={sensorForm.air_temperature}
                onChange={(e) => setSensorForm((p) => ({ ...p, air_temperature: e.target.value }))}
                className="font-mono-tabular w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Process Temperature [K]
              </label>
              <input
                type="number"
                step="0.1"
                required
                value={sensorForm.process_temperature}
                onChange={(e) =>
                  setSensorForm((p) => ({ ...p, process_temperature: e.target.value }))
                }
                className="font-mono-tabular w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Rotational Speed [rpm]
              </label>
              <input
                type="number"
                step="1"
                required
                value={sensorForm.rotational_speed}
                onChange={(e) =>
                  setSensorForm((p) => ({ ...p, rotational_speed: e.target.value }))
                }
                className="font-mono-tabular w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Torque [Nm]
              </label>
              <input
                type="number"
                step="0.1"
                required
                value={sensorForm.torque}
                onChange={(e) => setSensorForm((p) => ({ ...p, torque: e.target.value }))}
                className="font-mono-tabular w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tool Wear [min]
              </label>
              <input
                type="number"
                step="1"
                required
                value={sensorForm.tool_wear}
                onChange={(e) => setSensorForm((p) => ({ ...p, tool_wear: e.target.value }))}
                className="font-mono-tabular w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          {predictError && <p className="text-xs font-medium text-rose-500">{predictError}</p>}

          <button
            type="submit"
            disabled={runningPredict}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {runningPredict ? 'Running Trained ML Models...' : 'Predict Failure & Detect Anomalies'}
          </button>
        </form>

        {/* Latest ML Prediction Output Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-6 dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Activity className="h-4.5 w-4.5 text-cyan-500" />
                Latest Trained ML Prediction Output
              </h2>
              {latestMlPrediction && <StatusBadge label={latestMlPrediction.riskLevel} />}
            </div>

            {!latestMlPrediction ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                Submit sensor readings on the left to execute Random Forest failure prediction and Isolation Forest anomaly detection.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
                    <p className="text-[11px] text-slate-500">Machine Failure</p>
                    <p
                      className={`font-mono-tabular mt-1 text-lg font-bold ${
                        latestMlPrediction.machineFailure === 'Yes'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {latestMlPrediction.machineFailure || 'No'}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
                    <p className="text-[11px] text-slate-500">Failure Probability</p>
                    <p className="font-mono-tabular mt-1 text-lg font-bold text-slate-900 dark:text-white">
                      {latestMlPrediction.probability}%
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
                    <p className="text-[11px] text-slate-500">Failure Risk</p>
                    <p className="mt-1">
                      <StatusBadge label={latestMlPrediction.riskLevel} />
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
                    <p className="text-[11px] text-slate-500">Isolation Forest</p>
                    <p
                      className={`font-mono-tabular mt-1 text-xs font-bold ${
                        latestMlPrediction.anomalyDetected
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {latestMlPrediction.anomalyDetected ? 'Anomaly Flagged' : 'Normal'}
                    </p>
                    <p className="font-mono-tabular text-[10px] text-slate-400">
                      Score: {latestMlPrediction.anomalyScore}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    Predicted Failure Category: {latestMlPrediction.failureMode}
                  </p>
                  <p className="mt-1 text-slate-500 dark:text-slate-400">
                    Model: {latestMlPrediction.modelVersion || 'ai4i2020-rf-iforest-v1'} · Asset:{' '}
                    {latestMlPrediction.machineId}
                  </p>
                  {latestMlPrediction.issues?.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
                      {latestMlPrediction.issues.slice(0, 3).map((iss, i) => (
                        <li key={i}>{iss}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Model Evaluation Metrics (from held-out AI4I 2020 test split) */}
      {clfMetrics && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div className="flex flex-col gap-1 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                <Cpu className="h-4.5 w-4.5 text-cyan-500" />
                Model Evaluation Metrics (AI4I 2020 Held-Out Test Set: {modelMetrics.dataset?.test_samples} Samples)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {clfMetrics.algorithm} · Imbalanced Failure Rate: {modelMetrics.dataset?.failure_rate_pct}%
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-slate-500">
              Trained: {modelMetrics.trained_at}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500">Accuracy</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {(clfMetrics.accuracy * 100).toFixed(2)}%
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500">Precision</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-cyan-600 dark:text-cyan-400">
                {(clfMetrics.precision * 100).toFixed(2)}%
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500">Recall</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-amber-600 dark:text-amber-400">
                {(clfMetrics.recall * 100).toFixed(2)}%
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500">F1-Score</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {(clfMetrics.f1_score * 100).toFixed(2)}%
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500">ROC-AUC</p>
              <p className="font-mono-tabular mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {(clfMetrics.roc_auc * 100).toFixed(2)}%
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] text-slate-500">Confusion Matrix</p>
              <p className="font-mono-tabular mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                TN:{clfMetrics.confusion_matrix.tn} FP:{clfMetrics.confusion_matrix.fp}
              </p>
              <p className="font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-200">
                FN:{clfMetrics.confusion_matrix.fn} TP:{clfMetrics.confusion_matrix.tp}
              </p>
            </div>
          </div>

          {isoMetrics && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:bg-slate-900/60 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {isoMetrics.algorithm} — Contamination: {isoMetrics.contamination} | Test Anomalies Flagged:{' '}
                {isoMetrics.test_anomalies_flagged} ({(isoMetrics.test_anomaly_rate * 100).toFixed(1)}%)
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <ShieldAlert className="h-3.5 w-3.5 text-cyan-500" />
                No target leakage (UDI, Product ID, TWF/HDF/PWF/OSF/RNF excluded from X)
              </span>
            </div>
          )}
        </section>
      )}

      {/* Fleet Risk Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Fleet Failure Risk Comparison
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Failure probability (%) across monitored assets
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['All', 'Critical', 'High', 'Medium', 'Low'].map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setRiskFilter(tier)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  riskFilter === tier
                    ? 'bg-cyan-500 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={filteredAssessments.slice(0, 10)} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis dataKey="machineId" tick={{ fill: tickColor, fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fill: tickColor, fontSize: 11 }} unit="%" />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0f172a' : '#ffffff',
                  borderColor: isDark ? '#334155' : '#cbd5e1',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                }}
                formatter={(value) => [`${value}%`, 'Failure Probability']}
              />
              <Bar dataKey="probability" radius={[6, 6, 0, 0]}>
                {filteredAssessments.slice(0, 10).map((entry) => (
                  <Cell key={entry.machineId} fill={RISK_COLORS[entry.riskLevel] || '#06b6d4'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Prediction History */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Prediction History (Persisted in MongoDB)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Recent Random Forest &amp; Isolation Forest evaluations
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 font-semibold tracking-wider text-slate-500 uppercase dark:bg-slate-900/70 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Record ID</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Machine ID</th>
                <th className="px-4 py-3">Failure Mode / Category</th>
                <th className="px-4 py-3">Probability</th>
                <th className="px-4 py-3">Risk</th>
                <th className="px-4 py-3">Anomaly / Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {predictionHistory.map((item) => (
                <tr key={item.id}>
                  <td className="font-mono-tabular px-4 py-3 text-slate-500">{item.id}</td>
                  <td className="font-mono-tabular px-4 py-3 text-slate-600 dark:text-slate-300">
                    {item.evaluatedAt}
                  </td>
                  <td className="font-mono-tabular px-4 py-3 font-semibold text-cyan-700 dark:text-cyan-300">
                    {item.machineId}
                  </td>
                  <td className="px-4 py-3 text-slate-800 dark:text-slate-200">{item.failureMode}</td>
                  <td className="font-mono-tabular px-4 py-3 font-bold">{item.probability}%</td>
                  <td className="px-4 py-3">
                    <StatusBadge label={item.riskLevel} />
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                    {item.horizon}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
