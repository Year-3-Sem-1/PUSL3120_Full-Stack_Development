import { Navigate, Outlet, useLocation } from "react-router-dom";
import logoUrl from "../assets/logo.webp";
import { useAuth } from "../hooks/useAuth.ts";

export function ProtectedRoute() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <div className="bg-app flex min-h-screen items-center justify-center p-6">
        <div className="surface-card animate-fade-up w-full max-w-sm p-8 text-center">
          <img src={logoUrl} alt="Restora" className="mx-auto h-8 w-auto" />
          <p className="text-heading mt-6 text-base font-extrabold tracking-tight">Restoring your session</p>
          <p className="text-secondary mt-1.5 text-sm">
            Verifying the secure refresh cookie and preparing the kitchen display.
          </p>
          <div className="mt-6 flex justify-center">
            <div className="loading-bar" role="progressbar" aria-label="Verifying session" />
          </div>
        </div>
      </div>
    );
  }

  if (status !== "authenticated" || !user || user.role !== "kitchen") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
