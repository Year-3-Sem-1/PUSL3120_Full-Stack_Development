import { useAuth } from "../hooks/useAuth.ts";
import { firstNameOf, formatLongDate, greetingFor, initialsFor, roleLabel } from "../utils/format.ts";

export function DashboardPage() {
  const { user } = useAuth();

  return (
    <div className="space-y-6 lg:space-y-8">
      <section className="hero-surface animate-fade-up rounded-[1.75rem] p-6 sm:p-8 lg:p-10">
        <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr] lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge badge-on-dark">Kitchen display</span>
              <span className="badge badge-on-dark-muted">Live workspace</span>
            </div>
            <p className="text-inverse-60 mt-6 text-[0.68rem] font-extrabold uppercase tracking-[0.24em]">
              {formatLongDate()}
            </p>
            <h2 className="text-inverse mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {greetingFor()}, {firstNameOf(user?.name)}.
            </h2>
            <p className="text-inverse-70 mt-3 max-w-xl text-sm leading-6">
              Your kitchen workspace is ready. Incoming orders will appear here as service begins.
            </p>
          </div>

          <div className="bg-inverse-10 border-inverse-15 rounded-2xl border p-5">
            <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">
              Signed in
            </p>
            <div className="mt-3 flex items-center gap-3">
              <span className="monogram monogram-accent h-10 w-10 text-xs">
                {initialsFor(user?.name ?? "Kitchen")}
              </span>
              <div className="min-w-0">
                <p className="text-inverse truncate text-sm font-extrabold">{user?.name}</p>
                <p className="text-inverse-65 truncate text-xs">{user?.email}</p>
              </div>
            </div>
            <span className="badge badge-on-dark-muted mt-4">{roleLabel(user?.role)}</span>
          </div>
        </div>
      </section>

      <section className="surface-card animate-fade-up p-6 sm:p-8 lg:p-10" aria-label="Kitchen board">
        <div className="mx-auto max-w-xl py-8 text-center sm:py-12">
          <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">
            Order board
          </p>
          <h3 className="text-heading mt-3 text-2xl font-extrabold tracking-tight">
            Nothing on the board yet
          </h3>
          <p className="text-secondary mx-auto mt-3 max-w-md text-sm leading-6">
            When a customer places an order it will arrive here. Keep this display open during
            service so the pass stays current.
          </p>
          <div className="border-lavender mx-auto mt-6 max-w-sm border-t pt-5">
            <span className="badge badge-neutral">Waiting for orders</span>
          </div>
        </div>
      </section>
    </div>
  );
}
