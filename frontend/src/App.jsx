import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { TelemetryProvider } from './context/TelemetryContext';
import { ThemeProvider } from './context/ThemeContext';
import AIPredictionsPage from './pages/AIPredictionsPage';
import AssistantPage from './pages/AssistantPage';
import DashboardPage from './pages/DashboardPage';
import DataUploadPage from './pages/DataUploadPage';
import MachineMonitoringPage from './pages/MachineMonitoringPage';
import MaintenanceRecommendationsPage from './pages/MaintenanceRecommendationsPage';
import ReportsPage from './pages/ReportsPage';
import RootCauseAnalysisPage from './pages/RootCauseAnalysisPage';

export default function App() {
  return (
    <ThemeProvider>
      <TelemetryProvider>
        <BrowserRouter>
          <Layout>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/monitoring" element={<MachineMonitoringPage />} />
              <Route path="/upload" element={<DataUploadPage />} />
              <Route path="/predictions" element={<AIPredictionsPage />} />
              <Route path="/root-cause" element={<RootCauseAnalysisPage />} />
              <Route path="/maintenance" element={<MaintenanceRecommendationsPage />} />
              <Route path="/assistant" element={<AssistantPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </BrowserRouter>
      </TelemetryProvider>
    </ThemeProvider>
  );
}
