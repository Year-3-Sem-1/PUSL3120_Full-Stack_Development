import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { AppShell } from "./components/AppShell.tsx";
import { AuthProvider } from "./context/AuthContext.tsx";
import { CustomersPage } from "./pages/CustomersPage.tsx";
import { DashboardPage } from "./pages/DashboardPage.tsx";
import { LiveFloorsPage } from "./pages/LiveFloorsPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { MenuPage } from "./pages/MenuPage.tsx";
import { SessionPage } from "./pages/SessionPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { StaffPage } from "./pages/StaffPage.tsx";
import { ProtectedRoute } from "./routes/ProtectedRoute.tsx";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/menu" element={<MenuPage />} />
                <Route path="/admin/menu" element={<Navigate to="/menu" replace />} />
                <Route path="/live-floors" element={<LiveFloorsPage />} />
                <Route path="/staff" element={<StaffPage />} />
                <Route path="/customers" element={<CustomersPage />} />
                <Route path="/session" element={<SessionPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster
          position="top-right"
          theme="light"
          closeButton={false}
          offset={20}
          icons={{
            success: null,
            info: null,
            warning: null,
            error: null,
            loading: null,
          }}
          toastOptions={{
            duration: 4200,
            classNames: {
              toast: "toast-surface px-4 py-3",
              title: "toast-title",
              description: "toast-description",
              success: "toast-success",
              error: "toast-error",
              info: "toast-info",
              warning: "toast-warning",
            },
          }}
        />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
