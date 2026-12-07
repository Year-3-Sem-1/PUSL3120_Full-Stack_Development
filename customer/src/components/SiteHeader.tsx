import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import logoUrl from "../assets/logo.webp";
import { useAuth } from "../hooks/useAuth.ts";

export function SiteHeader() {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      toast.success("You have been signed out.");
      navigate("/", { replace: true });
    } catch {
      toast.info("Signed out on this device.");
      navigate("/", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <header className="site-header border-lavender sticky top-0 z-30 border-b">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
        <Link to="/" className="flex items-center gap-2" aria-label="Restora home">
          <img src={logoUrl} alt="Restora" className="h-8 w-auto max-w-[9rem] object-contain sm:h-9" />
        </Link>

        <nav className="flex items-center gap-2" aria-label="Account">
          {status === "loading" ? (
            <span className="text-secondary hidden text-xs font-bold sm:block">Checking session</span>
          ) : user ? (
            <>
              <span className="badge badge-neutral hidden max-w-[12rem] truncate md:inline-flex">{user.name}</span>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="btn btn-outline btn-sm min-h-11"
              >
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm min-h-11">
                Log in
              </Link>
              <Link to="/signup" className="btn btn-primary btn-sm min-h-11">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
