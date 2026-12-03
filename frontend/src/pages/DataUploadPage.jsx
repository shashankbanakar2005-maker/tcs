import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useTelemetry } from '../context/TelemetryContext';
import { SAMPLE_CSV_TEMPLATE } from '../data/sampleData';
import { validateTelemetryRows } from '../utils/telemetryAnalysis';

const ACCEPTED_EXTENSIONS = ['.csv', '.xlsx', '.xls'];
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export default function DataUploadPage() {
  const { applyUploadedDataset } = useTelemetry();
  const fileInputRef = useRef(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState('idle'); // idle | reading | validating | complete | error
  const [validationResult, setValidationResult] = useState(null);
  const [fileError, setFileError] = useState('');
  const [appliedMessage, setAppliedMessage] = useState('');

  const downloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'sample_sensor_telemetry.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const resetUpload = () => {
    setSelectedFile(null);
    setProgress(0);
    setUploadStage('idle');
    setValidationResult(null);
    setFileError('');
    setAppliedMessage('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processFile = (file) => {
    if (!file) return;
    setFileError('');
    setAppliedMessage('');
    setValidationResult(null);

    const lowerName = file.name.toLowerCase();
    const validExt = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!validExt) {
      setFileError('Unsupported file format. Please upload a .csv, .xlsx, or .xls file.');
      setUploadStage('error');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setFileError('File exceeds the 10 MB client-side preview limit.');
      setUploadStage('error');
      return;
    }

    setSelectedFile(file);
    setUploadStage('reading');
    setProgress(25);

    const reader = new FileReader();
    reader.onload = (evt) => {
      setProgress(60);
      setUploadStage('validating');

      setTimeout(() => {
        try {
          const data = new Uint8Array(evt.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheet];
          const rows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

          const result = validateTelemetryRows(rows);
          setValidationResult(result);
          setProgress(100);
          setUploadStage(result.partialValid ? 'complete' : 'error');
        } catch (err) {
          setFileError(`Unable to parse spreadsheet: ${err.message}`);
          setUploadStage('error');
          setProgress(0);
        }
      }, 280);
    };

    reader.onerror = () => {
      setFileError('Failed to read file from disk.');
      setUploadStage('error');
      setProgress(0);
    };

    reader.readAsArrayBuffer(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    processFile(file);
  };

  const handleApplyToFleet = async () => {
    if (!validationResult?.validRows?.length || !selectedFile) return;
    const outcome = await applyUploadedDataset(
      validationResult.validRows,
      selectedFile.name,
      selectedFile
    );
    if (outcome?.mode === 'backend') {
      setAppliedMessage(
        `Synced ${outcome.response.persistedMachines} machine(s) to MongoDB via FastAPI (${outcome.response.alertsGenerated} alert(s) stored).`
      );
    } else {
      setAppliedMessage(
        `Applied ${validationResult.validRows.length} validated telemetry rows to the active local fleet dashboard & monitoring views.`
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sample Download */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Sensor Dataset Ingestion (CSV &amp; Excel)
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Required columns: <code className="font-mono-tabular text-cyan-600 dark:text-cyan-400">machine_id, temperature, vibration, pressure, rotational_speed</code>
          </p>
        </div>

        <button
          type="button"
          onClick={downloadSampleCsv}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Download className="h-4 w-4 text-cyan-500" />
          Download Sample CSV
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`relative rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-200 ${
          dragActive
            ? 'border-cyan-500 bg-cyan-500/8'
            : 'border-slate-300 bg-white hover:border-cyan-500/60 dark:border-slate-700 dark:bg-[#0f172a]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          onChange={(e) => processFile(e.target.files?.[0])}
          className="hidden"
          id="telemetry-file-input"
        />

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
          <UploadCloud className="h-7 w-7" />
        </div>

        <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
          Drop your CSV or Excel telemetry file here
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Supports .csv, .xlsx, and .xls up to 10 MB · Validated locally in browser before FastAPI upload
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <label
            htmlFor="telemetry-file-input"
            className="cursor-pointer rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-cyan-500"
          >
            Select Spreadsheet File
          </label>
          {selectedFile && (
            <button
              type="button"
              onClick={resetUpload}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear File
            </button>
          )}
        </div>
      </div>

      {/* Progress Indicator */}
      {selectedFile && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="h-5 w-5 text-cyan-500" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {selectedFile.name}
                </p>
                <p className="font-mono-tabular text-xs text-slate-500">
                  {(selectedFile.size / 1024).toFixed(1)} KB · Stage: {uploadStage}
                </p>
              </div>
            </div>
            <span className="font-mono-tabular text-sm font-bold text-cyan-600 dark:text-cyan-400">
              {progress}%
            </span>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                uploadStage === 'error' ? 'bg-rose-500' : 'bg-cyan-500'
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Validation Errors */}
      {(fileError || (validationResult && !validationResult.isValid)) && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/8 p-4 text-sm text-rose-700 dark:text-rose-300">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
            <div className="space-y-1">
              <p className="font-semibold">Validation Findings</p>
              {fileError && <p className="text-xs">{fileError}</p>}
              {validationResult?.errors?.map((err, i) => (
                <p key={i} className="text-xs">
                  {err}
                </p>
              ))}
              {validationResult?.rowIssues?.slice(0, 5).map((r) => (
                <p key={r.rowNumber} className="font-mono-tabular text-xs">
                  Row {r.rowNumber} ({r.machineId}): {r.issues.join('; ')}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Validation Success + Apply Action */}
      {validationResult?.partialValid && (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            <div>
              <p className="text-sm font-semibold">
                Validation Ready — {validationResult.validRows.length} valid row(s) parsed
              </p>
              <p className="text-xs opacity-90">
                {validationResult.rowIssues.length === 0
                  ? 'All schema columns and sensor bounds passed validation.'
                  : `${validationResult.rowIssues.length} invalid row(s) will be skipped if applied.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleApplyToFleet}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500"
          >
            <Sparkles className="h-4 w-4" />
            Load Validated Rows into App
          </button>
        </div>
      )}

      {appliedMessage && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-xs font-medium text-cyan-800 dark:text-cyan-200">
          {appliedMessage}
        </div>
      )}

      {/* Dataset Preview Table */}
      {validationResult?.previewRows?.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Dataset Preview ({validationResult.previewRows.length} rows)
            </h3>
            <span className="font-mono-tabular text-xs text-slate-500">
              Showing first {Math.min(50, validationResult.previewRows.length)} rows
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-semibold tracking-wider text-slate-500 uppercase dark:bg-slate-900/70 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Row</th>
                  <th className="px-4 py-3">machine_id</th>
                  <th className="px-4 py-3">temperature</th>
                  <th className="px-4 py-3">vibration</th>
                  <th className="px-4 py-3">pressure</th>
                  <th className="px-4 py-3">rotational_speed</th>
                  <th className="px-4 py-3">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {validationResult.previewRows.slice(0, 50).map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={row.hasError ? 'bg-rose-500/8' : ''}
                  >
                    <td className="font-mono-tabular px-4 py-2.5 text-slate-500">
                      {row.rowNumber}
                    </td>
                    <td className="font-mono-tabular px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {row.machine_id || '—'}
                    </td>
                    <td className="font-mono-tabular px-4 py-2.5">{row.temperature}</td>
                    <td className="font-mono-tabular px-4 py-2.5">{row.vibration}</td>
                    <td className="font-mono-tabular px-4 py-2.5">{row.pressure}</td>
                    <td className="font-mono-tabular px-4 py-2.5">{row.rotational_speed}</td>
                    <td className="px-4 py-2.5">
                      {row.hasError ? (
                        <span className="text-rose-600 dark:text-rose-400">
                          {row.issues.join(', ')}
                        </span>
                      ) : (
                        <span className="font-medium text-emerald-600 dark:text-emerald-400">
                          Valid
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
