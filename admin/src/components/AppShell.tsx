import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import logoUrl from "../assets/logo.webp";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import { firstNameOf, formatLongDate, initialsFor, roleLabel } from "../utils/format.ts";

const navItems = [
  { to: "/dashboard", code: "01", label: "Overview", caption: "Directory pulse" },
  { to: "/menu", code: "02", label: "Menu Catalog", caption: "Dishes and pricing" },
  { to: "/staff", code: "03", label: "Staff & admins", caption: "Access and roles" },
  { to: "/customers", code: "04", label: "Customers", caption: "Profiles and status" },
  { to: "/session", code: "05", label: "Session & JWT", caption: "Token security" },
  { to: "/settings", code: "06", label: "Settings", caption: "Timers and hours" },
  { to: "/live-floors", code: "06", label: "Live floors & tables", caption: "Halls and live tables" },
];

const routeTitles: Record<string, { title: string; subtitle: string; section: string }> = {
  "/dashboard": {
    title: "Operations overview",
    subtitle: "Monitor staff access, customer account health, and your security posture.",
    section: "Overview",
  },
  "/menu": {
    title: "Menu Catalog Manager",
    subtitle: "Controls menu categories, LKR pricing, and real-time dish availability.",
    section: "Menu Catalog",
  },
  "/staff": {
    title: "Staff & admin accounts",
    subtitle: "Provision team access, update roles, and manage active sessions.",
    section: "Staff",
  },
  "/customers": {
    title: "Customer accounts",
    subtitle: "Review customer profiles, update no-show counts, and control access.",
    section: "Customers",
  },
  "/session": {
    title: "Session & JWT security",
    subtitle: "Inspect token claims, rotate refresh sessions, and audit active devices.",
    section: "Security",
  },
  "/settings": {
    title: "Restaurant settings",
    subtitle: "Configure regional defaults, automation timers, and weekly operating hours.",
    section: "Settings",
  },
  "/live-floors": {
    title: "Live floor & tables monitor",
    subtitle: "Real-time overview of table status, active sessions, and live bills across both halls.",
    section: "Live Floors & Tables",
  },
};

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const meta = routeTitles[location.pathname] ?? routeTitles["/dashboard"];
  const today = formatLongDate();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [mobileOpen]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      toast.success("Signed out securely.");
    } catch {
      toast.info("Signed out on this device.");
    } finally {
      setSigningOut(false);
      navigate("/login", { replace: true });
    }
  };

  return (
    <div className="bg-app min-h-screen lg:flex">
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="modal-overlay fixed inset-0 z-40 lg:hidden"
        />
      ) : null}

      <aside
        id="admin-navigation"
        className={cn(
          "bg-surface border-lavender fixed inset-y-0 left-0 z-50 flex w-[19rem] flex-col border-r px-4 py-5 transition-transform duration-300 ease-out lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:translate-x-0 lg:px-5",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Admin navigation"
      >
        <div className="flex items-center justify-between gap-3">
          <NavLink to="/dashboard" className="flex min-w-0 items-center gap-3" onClick={() => setMobileOpen(false)}>
            <img src={logoUrl} alt="Restora" className="h-8 w-auto max-w-[9.5rem] object-contain" />
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="btn btn-secondary btn-sm lg:hidden"
            aria-label="Close navigation"
          >
            Close
          </button>
        </div>

        <div className="border-lavender mt-5 border-t pt-5">
          <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.22em]">Operations workspace</p>
          <p className="text-heading mt-1 text-sm font-bold">Administrator console</p>
        </div>

        <nav className="mt-5 space-y-1.5" aria-label="Primary navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => cn("nav-item", isActive && "nav-item-active")}
            >
              {({ isActive }) => (
                <>
                  <span className="nav-code">{item.code}</span>
                  <span className="min-w-0">
                    <span className={cn("block text-sm font-extrabold", isActive ? "text-inverse" : "text-heading")}>
                      {item.label}
                    </span>
                    <span className={cn("nav-caption block", isActive && "text-inverse-75")}>{item.caption}</span>
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto space-y-3 pt-6">
          <div className="border-lavender rounded-2xl border bg-surface p-3.5">
            <div className="flex items-center gap-3">
              <span className="monogram monogram-dark h-10 w-10 text-xs">{initialsFor(user?.name ?? "Admin")}</span>
              <div className="min-w-0">
                <p className="text-heading truncate text-sm font-extrabold">{user?.name ?? "Administrator"}</p>
                <p className="text-secondary truncate text-xs">{user?.email}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="badge badge-neutral">{roleLabel(user?.role)}</span>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="btn btn-dark btn-sm"
              >
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="topbar border-lavender sticky top-0 z-30 border-b px-4 py-4 sm:px-6 lg:px-10">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen((open) => !open)}
                className="btn btn-secondary btn-sm lg:hidden"
                aria-expanded={mobileOpen}
                aria-controls="admin-navigation"
              >
                {mobileOpen ? "Close" : "Menu"}
              </button>

              <div className="min-w-0">
                <p className="text-secondary truncate text-[0.62rem] font-extrabold uppercase tracking-[0.2em]">
                  Restora / Admin / {meta.section}
                </p>
                <h1 className="text-heading mt-1 truncate text-xl font-extrabold tracking-tight sm:text-2xl">
                  {meta.title}
                </h1>
                <p className="text-secondary mt-1 hidden text-xs leading-5 sm:block">{meta.subtitle}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <div className="border-lavender hidden rounded-xl border bg-surface px-3.5 py-2 text-right sm:block">
                <p className="text-secondary text-[0.6rem] font-extrabold uppercase tracking-[0.16em]">{today}</p>
                <p className="text-heading mt-0.5 text-xs font-bold">
                  {firstNameOf(user?.name)}, signed in
                </p>
              </div>
              <span className="badge badge-success hidden md:inline-flex">
                <span className="status-dot status-dot-success" />
                Live session
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-10">
          <Outlet />
        </main>

        <footer className="border-lavender border-t px-4 py-5 sm:px-6 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-secondary text-[0.68rem] font-semibold uppercase tracking-[0.16em]">
              Restora Admin
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
