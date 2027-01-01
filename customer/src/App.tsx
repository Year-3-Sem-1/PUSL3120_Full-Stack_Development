import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider } from "./context/AuthContext.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { MenuPage } from "./pages/MenuPage.tsx";
import { ReservationsPage } from "./pages/ReservationsPage.tsx";
import { ReservePage } from "./pages/ReservePage.tsx";
import { SignupPage } from "./pages/SignupPage.tsx";
import { TakeawayPage } from "./pages/TakeawayPage.tsx";
import { VerifyEmailPage } from "./pages/VerifyEmailPage.tsx";
import { TablePage } from "./pages/TablePage.tsx";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/menu" element={<MenuPage />} />
        <Route path="/*" element={<CustomerRoutes />} />
      </Routes>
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
    </BrowserRouter>
  );
}

function CustomerRoutes() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/reservations" element={<ReservationsPage />} />
        <Route path="/reserve" element={<ReservePage />} />
        <Route path="/takeaway" element={<TakeawayPage />} />
        <Route path="/takeaway/:code" element={<TakeawayPage />} />
        <Route path="/t/:qrToken" element={<ScannedCode />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}

function ScannedCode() {
  const { qrToken = "" } = useParams();
  return <TablePage qrToken={qrToken} />;
}

export default App;
