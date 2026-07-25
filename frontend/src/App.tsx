import { Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import AppLayout from "./components/AppLayout";
import Dashboard from "./pages/Dashboard";
import LiveDemo from "./pages/LiveDemo";
import GpusPage from "./pages/Gpus";
import SchedulerPage from "./pages/Scheduler";
import JobQueuePage from "./pages/JobQueue";
import PredictionsPage from "./pages/Predictions";
import OptimizationPage from "./pages/Optimization";
import DecisionLogsPage from "./pages/DecisionLogs";
import ApprovalCenter from "./pages/ApprovalCenter";
import TeamsPage from "./pages/Teams";
import BenchmarkPage from "./pages/Benchmark";
import SettingsPage from "./pages/Settings";
import NotFound from "./pages/NotFound";
import { useAuth, useAdminAuth } from "./lib/useAuth";
import AdminLogin from "./pages/AdminLogin";
import AdminLayout from "./components/AdminLayout";
import AdminOverview from "./pages/admin/AdminOverview";
import AdminCreateGpu from "./pages/admin/AdminCreateGpu";
import AdminOperators from "./pages/admin/AdminOperators";
import AdminGpuAccess from "./pages/admin/AdminGpuAccess";
import AdminGpuRequests from "./pages/admin/AdminGpuRequests";
import AdminSettings from "./pages/admin/AdminSettings";
import ApiHealthBanner from "./components/ApiHealthBanner";

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { isAdminAuthenticated } = useAdminAuth();
  if (!isAdminAuthenticated) return <Navigate to="/admin/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <>
      <ApiHealthBanner />
      <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="live-demo" element={<LiveDemo />} />
        <Route path="gpus" element={<GpusPage />} />
        <Route path="scheduler" element={<SchedulerPage />} />
        <Route path="jobs" element={<JobQueuePage />} />
        <Route path="predictions" element={<PredictionsPage />} />
        <Route path="optimization" element={<OptimizationPage />} />
        <Route path="logs" element={<DecisionLogsPage />} />
        <Route path="approval-center" element={<ApprovalCenter />} />
        <Route path="teams" element={<TeamsPage />} />
        <Route path="benchmark" element={<BenchmarkPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        path="/admin"
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route index element={<Navigate to="/admin/overview" replace />} />
        <Route path="overview" element={<AdminOverview />} />
        <Route path="create-gpu" element={<AdminCreateGpu />} />
        <Route path="gpu-requests" element={<AdminGpuRequests />} />
        <Route path="operators" element={<AdminOperators />} />
        <Route path="gpu-access" element={<AdminGpuAccess />} />
        <Route path="settings" element={<AdminSettings />} />
      </Route>

      <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
