import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ProtectedRoute } from './components/ProtectedRoute';
import { refreshSessionSingleFlight } from './lib/apiClient';
import { AllTasksPage } from './pages/AllTasksPage';
import { FutureModulePage } from './pages/FutureModulePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import { UpcomingPage } from './pages/UpcomingPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
    },
  },
});

function ProtectedLayout() {
  return (
    <ProtectedRoute>
      <AppShell>
        <Outlet />
      </AppShell>
    </ProtectedRoute>
  );
}

export function App() {
  useEffect(() => {
    void refreshSessionSingleFlight();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route element={<ProtectedLayout />}>
            <Route path="/" element={<Navigate to="/today" replace />} />
            <Route path="/today" element={<TodayPage />} />
            <Route path="/tasks" element={<AllTasksPage />} />
            <Route path="/upcoming" element={<UpcomingPage />} />
            <Route
              path="/planner"
              element={
                <FutureModulePage
                  title="Planner"
                  pillar="PLAN"
                  plannedPhase="Phase 2 (P1)"
                  summary="Deterministic workload feasibility, finish-to-start task dependencies, estimation calibration, and explainable next-task recommendations."
                />
              }
            />
            <Route
              path="/focus"
              element={
                <FutureModulePage
                  title="Focus"
                  pillar="FOCUS"
                  plannedPhase="Phase 2 (P1)"
                  summary="Task-linked Pomodoro, deep work, stopwatch, and manual effort tracking powered by timestamp calculations."
                />
              }
            />
            <Route
              path="/world"
              element={
                <FutureModulePage
                  title="My World"
                  pillar="GROW"
                  plannedPhase="Phase 3 (P2)"
                  summary="Optional, non-punitive evolving SVG environment backed by an idempotent server-authoritative reward ledger."
                />
              }
            />
            <Route
              path="/insights"
              element={
                <FutureModulePage
                  title="Insights"
                  pillar="PLAN"
                  plannedPhase="Phase 3 (P2)"
                  summary="Historical effort accuracy, focus distribution, and private JSON/CSV data exports."
                />
              }
            />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
