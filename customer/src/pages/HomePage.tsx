import { Link } from "react-router-dom";
import { SiteHeader } from "../components/SiteHeader.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { firstNameOf, formatLongDate, initialsFor } from "../utils/format.ts";

export function HomePage() {
  const { status, user } = useAuth();
  const signedIn = status === "authenticated" && Boolean(user);

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <SiteHeader />

      <main className="flex-1 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="mx-auto w-full max-w-6xl space-y-6">
          <section className="hero-surface animate-fade-up rounded-[1.75rem] p-6 sm:p-9 lg:p-12">
            <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="badge badge-on-dark">Restora customer</span>
                  <span className="badge badge-on-dark-muted">{signedIn ? "Session active" : "Signed out"}</span>
                </div>

                <p className="text-inverse-60 mt-6 text-[0.68rem] font-extrabold uppercase tracking-[0.24em]">
                  {formatLongDate()}
                </p>
                <h1 className="text-inverse mt-2 text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl lg:text-5xl">
                  {signedIn ? `Welcome back, ${firstNameOf(user?.name)}.` : "Your table is waiting."}
                </h1>
                <p className="text-inverse-70 mt-4 max-w-xl text-sm leading-7">
                  {signedIn
                    ? "You are signed in to Restora. Menus, orders, and reservations will appear here as the customer experience is built."
                    : "Sign in to order from your table, manage bookings, and keep your details up to date. New here? Create an account in under a minute."}
                </p>

                {signedIn ? (
                  <div className="bg-inverse-10 border-inverse-15 mt-8 rounded-2xl border p-4 sm:p-5">
                    <p className="text-inverse-60 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">
                      Signed in as
                    </p>
                    <div className="mt-3 flex items-center gap-3">
                      <span className="monogram monogram-accent h-11 w-11 text-sm">
                        {initialsFor(user?.name ?? "Restora")}
                      </span>
                      <div className="min-w-0">
                        <p className="text-inverse truncate text-sm font-extrabold">{user?.name}</p>
                        <p className="text-inverse-75 truncate text-xs">{user?.email}</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                    <Link to="/login" className="btn btn-primary btn-lg">
                      Log in
                    </Link>
                    <Link to="/signup" className="btn btn-on-dark-outline btn-lg">
                      Create an account
                    </Link>
                  </div>
                )}
              </div>

              <div className="border-inverse-15 bg-inverse-10 rounded-2xl border p-5">
                <p className="text-inverse-60 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">
                  Customer space
                </p>
                <ul className="text-inverse-75 mt-4 space-y-3 text-sm leading-6">
                  <li className="flex items-start gap-3">
                    <span className="badge badge-on-dark font-mono-code">01</span>
                    <span>Secure sign-in with an HttpOnly refresh cookie.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="badge badge-on-dark font-mono-code">02</span>
                    <span>Your access token stays in this tab only.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="badge badge-on-dark font-mono-code">03</span>
                    <span>One customer session per device, no shared cookies.</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <section className="surface-card animate-fade-up p-6 sm:p-10" aria-label="Customer home">
            <div className="mx-auto max-w-xl py-10 text-center sm:py-14">
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Home</p>
              <h2 className="text-heading mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Nothing here yet
              </h2>
              <p className="text-secondary mx-auto mt-3 max-w-md text-sm leading-6">
                This is the customer landing page. Ordering, menus, and reservations will appear here once those
                features are added.
              </p>
              <div className="border-lavender mx-auto mt-6 max-w-sm border-t pt-5">
                <span className="badge badge-neutral">{signedIn ? "Signed in" : "Browsing as a guest"}</span>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-lavender border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 sm:px-6 lg:px-8">
          <p className="text-secondary text-[0.68rem] font-semibold uppercase tracking-[0.16em]">Restora Customer</p>
          <p className="text-secondary text-xs">Order, book, and manage your table.</p>
        </div>
      </footer>
    </div>
  );
}
