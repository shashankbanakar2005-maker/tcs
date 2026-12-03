import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  INITIAL_ALERTS,
  INITIAL_MACHINES,
  INITIAL_MAINTENANCE_ACTIONS,
  SAMPLE_PREDICTION_HISTORY,
} from '../data/sampleData';
import {
  createMachine,
  fetchDashboard,
  fetchModelMetrics,
  fetchPredictions,
  runPrediction,
  uploadTelemetryFile,
} from '../services/api';
import { DEFAULT_THRESHOLDS, evaluateMachineStatus } from '../utils/telemetryAnalysis';

const TelemetryContext = createContext(null);

export function TelemetryProvider({ children }) {
  const [machines, setMachines] = useState(INITIAL_MACHINES);
  const [alerts, setAlerts] = useState(INITIAL_ALERTS);
  const [predictionHistory, setPredictionHistory] = useState(SAMPLE_PREDICTION_HISTORY);
  const [maintenanceActions, setMaintenanceActions] = useState(INITIAL_MAINTENANCE_ACTIONS);
  const [datasetSource, setDatasetSource] = useState('Sample Industrial Fleet (12 Assets)');
  const [generatedReports, setGeneratedReports] = useState([]);
  const [modelMetrics, setModelMetrics] = useState(null);
  const [latestMlPrediction, setLatestMlPrediction] = useState(null);
  const [backendStatus, setBackendStatus] = useState('connecting'); // connecting | connected | offline
  const [backendNotice, setBackendNotice] = useState('');

  const syncFromBackend = useCallback(async () => {
    try {
      const [dashboardData, predsData, metricsData] = await Promise.all([
        fetchDashboard(),
        fetchPredictions(),
        fetchModelMetrics().catch(() => null),
      ]);

      if (Array.isArray(dashboardData?.machines) && dashboardData.machines.length > 0) {
        setMachines(dashboardData.machines);
      }
      if (Array.isArray(dashboardData?.alerts)) {
        setAlerts(dashboardData.alerts);
      }
      if (Array.isArray(predsData) && predsData.length > 0) {
        setPredictionHistory(predsData);
        const mlRec = predsData.find((p) => p.rootCauseAnalysis && Object.keys(p.rootCauseAnalysis).length > 0);
        if (mlRec) setLatestMlPrediction(mlRec);
      }
      if (metricsData) {
        setModelMetrics(metricsData);
      }
      setDatasetSource(dashboardData?.dataSource || 'FastAPI + MongoDB Fleet');
      setBackendStatus('connected');
      setBackendNotice('');
      return true;
    } catch (err) {
      setBackendStatus('offline');
      setBackendNotice(err?.message || 'FastAPI backend unavailable; using local sample mode.');
      return false;
    }
  }, []);

  useEffect(() => {
    syncFromBackend();
  }, [syncFromBackend]);

  const fleetStats = useMemo(() => {
    const total = machines.length;
    const healthy = machines.filter((m) => m.status === 'Healthy').length;
    const attention = machines.filter((m) => m.status === 'Attention').length;
    const critical = machines.filter((m) => m.status === 'Critical').length;
    return { total, healthy, attention, critical };
  }, [machines]);

  const applyUploadedDataset = async (validRows, fileName, rawFile = null) => {
    // If FastAPI backend is reachable and file object is available, persist to MongoDB via /api/upload
    if (rawFile && backendStatus === 'connected') {
      try {
        const uploadRes = await uploadTelemetryFile(rawFile);
        await syncFromBackend();
        setDatasetSource(`MongoDB: ${fileName} (${uploadRes.persistedMachines} synced)`);
        return { mode: 'backend', response: uploadRes };
      } catch (err) {
        // Fallback to local state if backend call fails transiently
        setBackendNotice(err?.message || 'Backend upload failed; applied locally.');
      }
    }

    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const updatedMachines = [...machines];
    const newAlerts = [];

    validRows.forEach((row) => {
      const existingIdx = updatedMachines.findIndex(
        (m) => m.id.toLowerCase() === row.machine_id.toLowerCase()
      );
      const thresholds =
        existingIdx >= 0 ? updatedMachines[existingIdx].thresholds : DEFAULT_THRESHOLDS;

      const status = evaluateMachineStatus(
        {
          temperature: row.temperature,
          vibration: row.vibration,
          pressure: row.pressure,
        },
        thresholds
      );

      if (existingIdx >= 0) {
        const existing = updatedMachines[existingIdx];
        const nextHistory = [
          ...existing.history.slice(1),
          {
            time: nowStr.slice(11),
            temperature: row.temperature,
            vibration: row.vibration,
            pressure: row.pressure,
            rotationalSpeed: row.rotational_speed,
          },
        ];
        updatedMachines[existingIdx] = {
          ...existing,
          temperature: row.temperature,
          vibration: row.vibration,
          pressure: row.pressure,
          rotationalSpeed: row.rotational_speed,
          operatingHours: row.operating_hours || existing.operatingHours,
          status,
          lastUpdated: nowStr,
          history: nextHistory,
        };
      } else {
        updatedMachines.push({
          id: row.machine_id,
          name: row.name,
          type: row.type,
          location: row.location,
          temperature: row.temperature,
          vibration: row.vibration,
          pressure: row.pressure,
          rotationalSpeed: row.rotational_speed,
          status,
          operatingHours: row.operating_hours || 1200,
          lastUpdated: nowStr,
          thresholds,
          history: Array.from({ length: 12 }, (_, idx) => ({
            time: `${String(idx * 2).padStart(2, '0')}:00`,
            temperature: Number((row.temperature - (11 - idx) * 0.3).toFixed(1)),
            vibration: Number(Math.max(0.4, row.vibration - (11 - idx) * 0.05).toFixed(2)),
            pressure: row.pressure,
            rotationalSpeed: row.rotational_speed,
          })),
        });
      }

      if (status === 'Critical' || status === 'Attention') {
        newAlerts.push({
          id: `UPL-${Math.floor(1000 + Math.random() * 9000)}`,
          machineId: row.machine_id,
          machineName: existingIdx >= 0 ? updatedMachines[existingIdx].name : row.name,
          severity: status === 'Critical' ? 'Critical' : 'Warning',
          parameter: 'Uploaded Telemetry Threshold',
          reading: `${row.temperature} °C | ${row.vibration} mm/s | ${row.pressure} bar`,
          message: `Uploaded dataset row triggered ${status.toLowerCase()} threshold screening.`,
          timestamp: nowStr,
        });
      }
    });

    setMachines(updatedMachines);
    if (newAlerts.length > 0) {
      setAlerts((prev) => [...newAlerts, ...prev].slice(0, 15));
    }
    setDatasetSource(`Uploaded (Local): ${fileName} (${validRows.length} rows)`);
    return { mode: 'local' };
  };

  const registerMachine = async (payload) => {
    if (backendStatus === 'connected') {
      const created = await createMachine(payload);
      await syncFromBackend();
      return { mode: 'backend', machine: created };
    }

    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const thresholds = DEFAULT_THRESHOLDS;
    const status = evaluateMachineStatus(
      {
        temperature: Number(payload.temperature),
        vibration: Number(payload.vibration),
        pressure: Number(payload.pressure),
      },
      thresholds
    );
    const localMachine = {
      ...payload,
      temperature: Number(payload.temperature),
      vibration: Number(payload.vibration),
      pressure: Number(payload.pressure),
      rotationalSpeed: Number(payload.rotationalSpeed),
      operatingHours: Number(payload.operatingHours || 0),
      status,
      lastUpdated: nowStr,
      thresholds,
      history: [
        {
          time: nowStr.slice(11),
          temperature: Number(payload.temperature),
          vibration: Number(payload.vibration),
          pressure: Number(payload.pressure),
          rotationalSpeed: Number(payload.rotationalSpeed),
        },
      ],
    };
    setMachines((prev) => [localMachine, ...prev]);
    return { mode: 'local', machine: localMachine };
  };

  const triggerPredictionScreening = async (payloadOrMachineId) => {
    const payload =
      typeof payloadOrMachineId === 'string'
        ? { machine_id: payloadOrMachineId }
        : payloadOrMachineId;

    if (backendStatus === 'connected') {
      const record = await runPrediction(payload);
      setLatestMlPrediction(record);
      await syncFromBackend();
      return { mode: 'backend', record };
    }
    return { mode: 'local' };
  };

  const resetToSampleData = () => {
    setMachines(INITIAL_MACHINES);
    setAlerts(INITIAL_ALERTS);
    setPredictionHistory(SAMPLE_PREDICTION_HISTORY);
    setMaintenanceActions(INITIAL_MAINTENANCE_ACTIONS);
    setDatasetSource('Sample Industrial Fleet (12 Assets)');
  };

  const updateMaintenanceStatus = (actionId, nextStatus) => {
    setMaintenanceActions((prev) =>
      prev.map((item) => (item.id === actionId ? { ...item, status: nextStatus } : item))
    );
  };

  const addGeneratedReportLog = (reportMeta) => {
    setGeneratedReports((prev) => [reportMeta, ...prev]);
  };

  return (
    <TelemetryContext.Provider
      value={{
        machines,
        alerts,
        predictionHistory,
        maintenanceActions,
        fleetStats,
        datasetSource,
        generatedReports,
        modelMetrics,
        latestMlPrediction,
        backendStatus,
        backendNotice,
        syncFromBackend,
        applyUploadedDataset,
        registerMachine,
        triggerPredictionScreening,
        resetToSampleData,
        updateMaintenanceStatus,
        addGeneratedReportLog,
      }}
    >
      {children}
    </TelemetryContext.Provider>
  );
}

export function useTelemetry() {
  const ctx = useContext(TelemetryContext);
  if (!ctx) throw new Error('useTelemetry must be used inside TelemetryProvider');
  return ctx;
}
