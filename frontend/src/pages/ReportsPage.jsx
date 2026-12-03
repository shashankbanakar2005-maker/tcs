import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CheckSquare, FileDown, FileText, History } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTelemetry } from '../context/TelemetryContext';
import { SAMPLE_ROOT_CAUSES } from '../data/sampleData';
import { getBackendPdfUrl } from '../services/api';
import { computeRuleScreening } from '../utils/telemetryAnalysis';

export default function ReportsPage() {
  const {
    machines,
    fleetStats,
    maintenanceActions,
    datasetSource,
    backendStatus,
    generatedReports,
    addGeneratedReportLog,
  } = useTelemetry();

  const [reportTitle, setReportTitle] = useState('Industrial Predictive Maintenance Report');
  const [plantName, setPlantName] = useState('Plant Alpha — Manufacturing Operations');
  const [scopeMachineId, setScopeMachineId] = useState('ALL');
  const [sections, setSections] = useState({
    fleetSummary: true,
    sensorTelemetry: true,
    riskScreening: true,
    rootCauseSummary: true,
    maintenancePlan: true,
  });

  const scopedMachines = useMemo(() => {
    if (scopeMachineId === 'ALL') return machines;
    return machines.filter((m) => m.id === scopeMachineId);
  }, [machines, scopeMachineId]);

  const toggleSection = (key) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleGeneratePdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const nowText = new Date().toLocaleString();
    let cursorY = 18;

    // Header Banner
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 32, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.text(reportTitle || 'Predictive Maintenance Report', 14, 14);
    doc.setFontSize(9.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${plantName}  |  Generated: ${nowText}`, 14, 21);
    doc.text(`Data Source: ${datasetSource} (Frontend Sample / Threshold Mode)`, 14, 27);

    cursorY = 40;
    doc.setTextColor(15, 23, 42);

    if (sections.fleetSummary) {
      doc.setFontSize(12);
      doc.text('1. Fleet Health Executive Summary', 14, cursorY);
      cursorY += 4;

      autoTable(doc, {
        startY: cursorY,
        head: [['Total Machines', 'Healthy', 'Requiring Attention', 'Critical', 'Scope']],
        body: [
          [
            String(fleetStats.total),
            String(fleetStats.healthy),
            String(fleetStats.attention),
            String(fleetStats.critical),
            scopeMachineId === 'ALL' ? 'Full Fleet' : scopeMachineId,
          ],
        ],
        theme: 'grid',
        headStyles: { fillColor: [8, 145, 178] },
        styles: { fontSize: 9 },
      });
      cursorY = (doc.lastAutoTable?.finalY || cursorY + 18) + 10;
    }

    if (sections.sensorTelemetry) {
      doc.setFontSize(12);
      doc.text('2. Machine Sensor Telemetry', 14, cursorY);
      cursorY += 4;

      autoTable(doc, {
        startY: cursorY,
        head: [['Machine ID', 'Asset Name', 'Temp (°C)', 'Vib (mm/s)', 'Pressure (bar)', 'Speed (RPM)', 'Status']],
        body: scopedMachines.map((m) => [
          m.id,
          m.name,
          m.temperature.toFixed(1),
          m.vibration.toFixed(2),
          m.pressure.toFixed(1),
          String(m.rotationalSpeed),
          m.status,
        ]),
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42] },
        styles: { fontSize: 8 },
      });
      cursorY = (doc.lastAutoTable?.finalY || cursorY + 24) + 10;
    }

    if (sections.riskScreening) {
      if (cursorY > 240) {
        doc.addPage();
        cursorY = 18;
      }
      doc.setFontSize(12);
      doc.text('3. Baseline Risk Screening (Sample / Threshold Rules)', 14, cursorY);
      cursorY += 4;

      autoTable(doc, {
        startY: cursorY,
        head: [['Machine ID', 'Risk Tier', 'Screening Index', 'Primary Threshold Findings']],
        body: scopedMachines.map((m) => {
          const s = computeRuleScreening(m);
          return [
            m.id,
            s.riskLevel,
            `${s.ruleScore}%`,
            s.issues.length > 0 ? s.issues.join('; ') : 'Within normal operating thresholds',
          ];
        }),
        theme: 'grid',
        headStyles: { fillColor: [8, 145, 178] },
        styles: { fontSize: 8 },
      });
      cursorY = (doc.lastAutoTable?.finalY || cursorY + 24) + 10;
    }

    if (sections.rootCauseSummary) {
      if (cursorY > 235) {
        doc.addPage();
        cursorY = 18;
      }
      doc.setFontSize(12);
      doc.text('4. Root Cause Diagnostics Summary', 14, cursorY);
      cursorY += 4;

      const rcaRows = scopedMachines
        .filter((m) => m.status !== 'Healthy' || SAMPLE_ROOT_CAUSES[m.id])
        .map((m) => {
          const rc = SAMPLE_ROOT_CAUSES[m.id];
          return [
            m.id,
            m.status,
            rc?.primaryHypothesis || 'Threshold exceedance noted; inspect mechanical & thermal load.',
          ];
        });

      autoTable(doc, {
        startY: cursorY,
        head: [['Machine ID', 'Status', 'Diagnostic Hypothesis']],
        body: rcaRows.length > 0 ? rcaRows : [['All', 'Healthy', 'No abnormal root cause signatures detected.']],
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42] },
        styles: { fontSize: 8 },
      });
      cursorY = (doc.lastAutoTable?.finalY || cursorY + 24) + 10;
    }

    if (sections.maintenancePlan) {
      if (cursorY > 235) {
        doc.addPage();
        cursorY = 18;
      }
      doc.setFontSize(12);
      doc.text('5. Recommended Maintenance Actions', 14, cursorY);
      cursorY += 4;

      const filteredMnt =
        scopeMachineId === 'ALL'
          ? maintenanceActions
          : maintenanceActions.filter((a) => a.machineId === scopeMachineId);

      autoTable(doc, {
        startY: cursorY,
        head: [['ID', 'Machine', 'Priority', 'Status', 'Recommended Action']],
        body:
          filteredMnt.length > 0
            ? filteredMnt.map((a) => [a.id, a.machineId, a.priority, a.status, a.action])
            : [['—', scopeMachineId, 'Low', 'Nominal', 'Continue routine preventive schedule.']],
        theme: 'grid',
        headStyles: { fillColor: [8, 145, 178] },
        styles: { fontSize: 8 },
      });
    }

    const safeFileName = `predictive-maintenance-report-${scopeMachineId.toLowerCase()}-${new Date()
      .toISOString()
      .slice(0, 10)}.pdf`;
    doc.save(safeFileName);

    addGeneratedReportLog({
      id: `RPT-${Math.floor(100 + Math.random() * 900)}`,
      fileName: safeFileName,
      scope: scopeMachineId === 'ALL' ? `All Fleet (${scopedMachines.length} assets)` : scopeMachineId,
      generatedAt: nowText,
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Report Configuration Form */}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-7 dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              PDF Maintenance Report Builder
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure report scope and download a formatted engineering PDF
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Report Title
            </label>
            <input
              type="text"
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Facility / Plant Name
            </label>
            <input
              type="text"
              value={plantName}
              onChange={(e) => setPlantName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Asset Scope
          </label>
          <select
            value={scopeMachineId}
            onChange={(e) => setScopeMachineId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="ALL">Entire Fleet ({machines.length} Machines)</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id} — {m.name} ({m.status})
              </option>
            ))}
          </select>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Include Report Sections
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[
              { key: 'fleetSummary', label: 'Executive Fleet Summary' },
              { key: 'sensorTelemetry', label: 'Machine Sensor Telemetry Table' },
              { key: 'riskScreening', label: 'Baseline Risk Screening' },
              { key: 'rootCauseSummary', label: 'Root Cause Diagnostics' },
              { key: 'maintenancePlan', label: 'Maintenance Action Plan' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleSection(item.key)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition ${
                  sections[item.key]
                    ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200'
                    : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900/50'
                }`}
              >
                <CheckSquare
                  className={`h-4 w-4 shrink-0 ${
                    sections[item.key] ? 'text-cyan-500' : 'text-slate-400'
                  }`}
                />
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={handleGeneratePdf}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-500"
          >
            <FileDown className="h-4.5 w-4.5" />
            Generate &amp; Download PDF Report
          </button>
          {backendStatus === 'connected' && (
            <a
              href={getBackendPdfUrl(scopeMachineId)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileDown className="h-4 w-4 text-cyan-500" />
              Backend PDF API
            </a>
          )}
        </div>
      </section>

      {/* Live Preview & Export History */}
      <section className="space-y-6 xl:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Export Snapshot Preview
          </h3>
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/70">
            <p className="font-semibold text-slate-900 dark:text-white">{reportTitle}</p>
            <p className="mt-0.5 text-slate-500">{plantName}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div>
                <span className="text-slate-500">Assets Included:</span>
                <p className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                  {scopedMachines.length} machine(s)
                </p>
              </div>
              <div>
                <span className="text-slate-500">Critical Assets:</span>
                <p className="font-mono-tabular font-semibold text-rose-600 dark:text-rose-400">
                  {scopedMachines.filter((m) => m.status === 'Critical').length}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <History className="h-4 w-4 text-cyan-500" />
            Generated Reports (This Session)
          </h3>

          {generatedReports.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              No PDF reports downloaded in this session yet. Click &ldquo;Generate &amp; Download PDF Report&rdquo; to export one.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {generatedReports.map((rpt) => (
                <li
                  key={rpt.id}
                  className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800"
                >
                  <p className="font-mono-tabular truncate font-semibold text-cyan-700 dark:text-cyan-300">
                    {rpt.fileName}
                  </p>
                  <p className="mt-0.5 text-slate-500">
                    Scope: {rpt.scope} · {rpt.generatedAt}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
