import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import PortalLayout from './components/ui/PortalLayout';

const Dashboard = lazy(() => import('./pages/portal/Dashboard'));
const NewCheckin = lazy(() => import('./pages/portal/checkins/NewCheckin'));
const VerifyPage = lazy(() => import('./pages/verify/VerifyPage'));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 2 * 60 * 1000, retry: 1 } },
});

function LoadingSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-green-700 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<LoadingSpinner />}>
          <Routes>
            {/* Public verify page — no layout wrapper */}
            <Route path="/verify/:lotId" element={<VerifyPage />} />

            {/* Authenticated portal */}
            <Route path="/portal" element={<PortalLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="soil/checkins/new" element={<NewCheckin />} />
              {/* Additional routes would be added here */}
            </Route>

            <Route path="*" element={<Navigate to="/portal/dashboard" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
