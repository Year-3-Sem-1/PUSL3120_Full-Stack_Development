import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import logoUrl from "../assets/logo.webp";
import { useAuth } from "../hooks/useAuth.ts";

interface SiteHeaderProps {
  onOpenReservations?: () => void;
  onOpenOrderHistory?: () => void;
}

const NAV_LINKS = [
  { id: "home", label: "Home" },
  { id: "menu", label: "Menu" },
  { id: "takeaway", label: "Takeaway" },
  { id: "reservations", label: "Reservations & Orders" },
  { id: "contact", label: "Contact" },
  { id: "about-us", label: "About Us" },
];

type IconName = "user" | "menu" | "close";

function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    user: (
      <>
        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </>
    ),
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    close: <path d="M18 6 6 18M6 6l12 12" />,
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function SiteHeader({
  onOpenReservations,
  onOpenOrderHistory,
}: SiteHeaderProps) {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const closeAll = () => {
    setMobileOpen(false);
    setProfileOpen(false);
  };

  const goTo = (id: string) => {
    closeAll();
    if (id === "menu") {
      navigate("/menu");
      return;
    }
    if (id === "takeaway") {
      navigate("/takeaway");
      return;
    }
    if (id === "reservations") {
      navigate("/reservations");
      return;
    }
    if (id === "home") window.scrollTo({ top: 0, behavior: "smooth" });
    else document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSignOut = async () => {
    closeAll();
    setSigningOut(true);
    try {
      await logout();
      toast.success("You have been signed out.");
    } catch {
      toast.info("Signed out on this device.");
    } finally {
      setSigningOut(false);
      navigate("/", { replace: true });
    }
  };

  return (
    <header className="site-header border-lavender sticky top-0 z-30 border-b shadow-soft">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-6 lg:gap-6 lg:px-8">
        <Link to="/" onClick={() => goTo("home")} className="shrink-0" aria-label="Restora home">
          <img src={logoUrl} alt="Restora" className="h-8 w-auto max-w-[9rem] object-contain sm:h-9" />
        </Link>

        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Primary">
          {NAV_LINKS.map((link) => (
            <button key={link.id} type="button" onClick={() => goTo(link.id)} className="btn btn-ghost btn-sm">
              {link.label}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">

          <div className="relative hidden md:block">
            {status === "loading" ? null : user ? (
              <>
                <button
                  type="button"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  aria-expanded={profileOpen}
                  className="bg-lavender-light border-lavender text-heading hover:bg-lavender inline-flex min-h-10 max-w-[12rem] items-center gap-2 rounded-full border py-1 pr-3.5 pl-1 text-xs font-extrabold transition-colors"
                >
                  <span className="bg-primary text-inverse flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
                    <Icon name="user" className="h-4 w-4" />
                  </span>
                  <span className="truncate">{user.name}</span>
                </button>
                {profileOpen ? (
                  <>
                    <button type="button" aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setProfileOpen(false)} />
                    <div className="surface-card shadow-lift animate-fade-up absolute right-0 z-20 mt-2 w-56 rounded-2xl p-2">
                      {onOpenReservations ? (
                        <button type="button" className="btn btn-ghost btn-sm w-full justify-start" onClick={() => { closeAll(); onOpenReservations(); }}>
                          Reservations &amp; Orders
                        </button>
                      ) : null}
                      {onOpenOrderHistory ? (
                        <button type="button" className="btn btn-ghost btn-sm w-full justify-start" onClick={() => { closeAll(); onOpenOrderHistory(); }}>
                          Order History
                        </button>
                      ) : null}
                      <div className="divider my-1" />
                      <button type="button" disabled={signingOut} className="btn btn-ghost btn-sm w-full justify-start" onClick={handleSignOut}>
                        {signingOut ? "Signing out..." : "Sign out"}
                      </button>
                    </div>
                  </>
                ) : null}
              </>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm">
                Log in
              </Link>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="btn btn-secondary btn-sm min-h-10 min-w-10 px-0 md:hidden"
          >
            <Icon name={mobileOpen ? "close" : "menu"} />
          </button>
        </div>
      </div>

      
      <nav className="border-lavender hidden items-center justify-center gap-1 border-t px-4 py-1.5 md:flex lg:hidden" aria-label="Sections">
        {NAV_LINKS.map((link) => (
          <button key={link.id} type="button" onClick={() => goTo(link.id)} className="btn btn-ghost btn-sm">
            {link.label}
          </button>
        ))}
      </nav>

      {mobileOpen ? (
        <div className="border-lavender bg-surface animate-fade-up space-y-3 border-t px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => (
              <button key={link.id} type="button" onClick={() => goTo(link.id)} className="btn btn-ghost btn-block justify-start">
                {link.label}
              </button>
            ))}
            {user ? (
              <>
                {onOpenReservations ? (
                  <button type="button" className="btn btn-ghost btn-block justify-start" onClick={() => { closeAll(); onOpenReservations(); }}>
                    Reservations &amp; Orders
                  </button>
                ) : null}
                {onOpenOrderHistory ? (
                  <button type="button" className="btn btn-ghost btn-block justify-start" onClick={() => { closeAll(); onOpenOrderHistory(); }}>
                    Order History
                  </button>
                ) : null}
              </>
            ) : null}
          </nav>
          <div className="divider" />
          {user ? (
            <div className="space-y-2.5">
              <div className="bg-app border-lavender flex items-center gap-3 rounded-2xl border px-3.5 py-2.5">
                <span className="bg-primary text-inverse flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
                  <Icon name="user" className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-heading truncate text-sm font-extrabold">{user.name}</p>
                  <p className="text-secondary truncate text-xs">{user.email}</p>
                </div>
              </div>
              <button type="button" onClick={handleSignOut} disabled={signingOut} className="btn btn-outline btn-block">
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          ) : status === "loading" ? null : (
            <Link to="/login" onClick={closeAll} className="btn btn-primary btn-block">
              Log in
            </Link>
          )}
        </div>
      ) : null}
    </header>
  );
}
