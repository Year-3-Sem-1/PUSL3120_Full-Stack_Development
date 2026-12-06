import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listCustomers, listStaff, listStaffSessions } from "../api/admin.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import {
  decodeJwtClaims,
  firstNameOf,
  formatDateOnly,
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  greetingFor,
  initialsFor,
  roleLabel,
} from "../utils/format.ts";

interface ChartPoint {
  x: number;
  y: number;
  value: number;
}

function buildSmoothPath(points: ChartPoint[]): string {
  if (points.length === 0) return "";
  return points.reduce((path, point, index, all) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = all[index - 1];
    const controlX = (previous.x + point.x) / 2;
    return `${path} C ${controlX} ${previous.y}, ${controlX} ${point.y}, ${point.x} ${point.y}`;
  }, "");
}

function Meter({ value, total, tone }: { value: number; total: number; tone: string }) {
  const percent = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div className="bg-lavender mt-4 h-1.5 w-full overflow-hidden rounded-full">
      <div className={cn("h-full rounded-full transition-all duration-500", tone)} style={{ width: `${percent}%` }} />
    </div>
  );
}

function StatSkeleton() {
  return (
    <div className="stat-card stat-card-lavender">
      <div className="skeleton h-3 w-24" />
      <div className="skeleton mt-4 h-9 w-20" />
      <div className="skeleton mt-3 h-3 w-32" />
    </div>
  );
}

function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, index) => (
        <tr key={index} className="table-row">
          <td className="px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="skeleton h-9 w-9 rounded-full" />
              <div className="space-y-1.5">
                <div className="skeleton h-3 w-28" />
                <div className="skeleton h-2.5 w-40" />
              </div>
            </div>
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-5 w-16 rounded-full" />
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-5 w-16 rounded-full" />
          </td>
          <td className="px-5 py-4">
            <div className="skeleton h-3 w-20" />
          </td>
        </tr>
      ))}
    </>
  );
}

export function DashboardPage() {
  const { user, accessToken } = useAuth();

  const staffAllQuery = useQuery({
    queryKey: ["admin", "dashboard", "staff-all"],
    queryFn: () => listStaff({ page: 1, limit: 100 }),
  });

  const customersAllQuery = useQuery({
    queryKey: ["admin", "dashboard", "customers-all"],
    queryFn: () => listCustomers({ page: 1, limit: 100 }),
  });

  const sessionsQuery = useQuery({
    queryKey: ["admin", "staff", "sessions", user?.id],
    queryFn: () => listStaffSessions(user!.id),
    enabled: Boolean(user?.id),
  });

  const staffList = staffAllQuery.data?.users ?? [];
  const staffTotal = staffAllQuery.data?.pagination.total ?? 0;
  const adminCount = staffList.filter((item) => item.role === "admin").length;
  const kitchenCount = staffList.filter((item) => item.role === "kitchen").length;
  const activeStaffCount = staffList.filter((item) => item.disabledAt === null).length;
  const disabledStaffCount = staffList.filter((item) => item.disabledAt !== null).length;

  const customerList = customersAllQuery.data?.customers ?? [];
  const customerTotal = customersAllQuery.data?.pagination.total ?? 0;
  const activeCustomerCount = customerList.filter((item) => item.disabledAt === null).length;
  const disabledCustomerCount = customerList.filter((item) => item.disabledAt !== null).length;

  const totalAccounts = staffTotal + customerTotal;
  const activeAccounts = activeStaffCount + activeCustomerCount;
  const disabledAccounts = disabledStaffCount + disabledCustomerCount;
  const healthPercent = totalAccounts > 0 ? Math.round((activeAccounts / totalAccounts) * 100) : 0;
  const isLoading = staffAllQuery.isLoading || customersAllQuery.isLoading;
  const hasError = staffAllQuery.isError || customersAllQuery.isError;

  const claims = decodeJwtClaims(accessToken);
  const tokenExpiry = claims?.exp ? new Date(claims.exp * 1000).toISOString() : null;
  const activeSessions = sessionsQuery.data?.length ?? 0;

  const allDates = [
    ...staffList.map((item) => new Date(item.createdAt).getTime()),
    ...customerList.map((item) => new Date(item.createdAt).getTime()),
  ].filter((value) => !Number.isNaN(value));

  const dayBuckets = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setHours(23, 59, 59, 999);
    date.setDate(date.getDate() - (5 - index));
    return date;
  });

  const cumulativeCounts = dayBuckets.map((bucket) => allDates.filter((createdAt) => createdAt <= bucket.getTime()).length);
  const dayLabels = dayBuckets.map((date, index) => {
    if (index === dayBuckets.length - 1) return "Today";
    return new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date);
  });

  const chartWidth = 640;
  const chartHeight = 240;
  const padding = { top: 18, right: 16, bottom: 34, left: 40 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;
  const chartMax = Math.max(...cumulativeCounts, 1);
  const chartPoints: ChartPoint[] = cumulativeCounts.map((value, index) => ({
    x: padding.left + (index * plotWidth) / (cumulativeCounts.length - 1),
    y: padding.top + plotHeight - (value / chartMax) * plotHeight,
    value,
  }));
  const linePath = buildSmoothPath(chartPoints);
  const firstPoint = chartPoints[0];
  const lastPoint = chartPoints[chartPoints.length - 1];
  const areaPath = `${linePath} L ${lastPoint.x} ${padding.top + plotHeight} L ${firstPoint.x} ${padding.top + plotHeight} Z`;

  const breakdown = [
    { label: "Administrators", value: adminCount, tone: "bar-dark" },
    { label: "Kitchen staff", value: kitchenCount, tone: "bar-primary" },
    { label: "Active customers", value: activeCustomerCount, tone: "bar-lavender" },
    { label: "Disabled accounts", value: disabledAccounts, tone: "bar-muted" },
  ];
  const breakdownMax = Math.max(...breakdown.map((item) => item.value), 1);

  const stats = [
    {
      label: "Total accounts",
      value: totalAccounts,
      detail: `${formatNumber(staffTotal)} staff · ${formatNumber(customerTotal)} customers`,
      tone: "stat-card-accent",
      meterTone: "bar-primary",
      meterValue: activeAccounts,
      meterTotal: totalAccounts,
    },
    {
      label: "Staff accounts",
      value: staffTotal,
      detail: `${activeStaffCount} active · ${disabledStaffCount} disabled`,
      tone: "stat-card-dark",
      meterTone: "bar-dark",
      meterValue: activeStaffCount,
      meterTotal: staffTotal,
    },
    {
      label: "Customer accounts",
      value: customerTotal,
      detail: `${activeCustomerCount} active · ${disabledCustomerCount} disabled`,
      tone: "stat-card-lavender",
      meterTone: "bar-lavender",
      meterValue: activeCustomerCount,
      meterTotal: customerTotal,
    },
    {
      label: "Needs attention",
      value: disabledAccounts,
      detail: disabledAccounts === 0 ? "Every account is currently active" : "Disabled accounts across both directories",
      tone: "stat-card-accent",
      meterTone: "bar-muted",
      meterValue: disabledAccounts,
      meterTotal: totalAccounts,
    },
  ];

  return (
    <div className="space-y-6 lg:space-y-8">
      {hasError ? (
        <div className="alert alert-error" role="alert">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-extrabold">Some dashboard data could not be loaded.</p>
              <p className="mt-1 text-xs leading-5">
                The admin API may be unavailable. Your session is still active; retry when the server is ready.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void staffAllQuery.refetch();
                void customersAllQuery.refetch();
              }}
              className="btn btn-dark btn-sm shrink-0"
            >
              Retry now
            </button>
          </div>
        </div>
      ) : null}

      <section className="hero-surface animate-fade-up rounded-[1.75rem] p-6 sm:p-8 lg:p-10">
        <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr] lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge badge-on-dark">Admin workspace</span>
              <span className="badge badge-on-dark-muted">Live directory data</span>
            </div>
            <p className="text-inverse-60 mt-6 text-[0.68rem] font-extrabold uppercase tracking-[0.24em]">
              {new Intl.DateTimeFormat("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}
            </p>
            <h2 className="text-inverse mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {greetingFor()}, {firstNameOf(user?.name)}.
            </h2>
            <p className="text-inverse-70 mt-3 max-w-xl text-sm leading-6">
              Here is the latest snapshot of staff access, customer accounts, and directory health across Restora.
            </p>
          </div>

          <div className="space-y-3">
            <div className="bg-inverse-10 border-inverse-15 rounded-2xl border p-5">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">
                    Directory health
                  </p>
                  <p className="text-inverse mt-2 text-3xl font-extrabold tracking-tight">
                    {isLoading ? "..." : `${healthPercent}%`}
                  </p>
                </div>
                <span className="badge badge-on-dark-muted">{formatNumber(activeAccounts)} active</span>
              </div>
              <div className="bg-inverse-12 mt-4 h-2 w-full overflow-hidden rounded-full">
                <div className="bg-primary h-full rounded-full transition-all duration-500" style={{ width: `${healthPercent}%` }} />
              </div>
              <p className="text-inverse-55 mt-2 text-[0.7rem]">
                {formatNumber(disabledAccounts)} account{disabledAccounts === 1 ? "" : "s"} currently paused.
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <Link to="/staff" className="btn btn-on-dark w-full">
                Manage staff access
              </Link>
              <Link to="/customers" className="btn btn-on-dark-outline w-full">
                Review customer directory
              </Link>
            </div>
          </div>
        </div>

        <div className="border-inverse-15 mt-8 grid gap-4 border-t pt-6 sm:grid-cols-3">
          <div>
            <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Total accounts</p>
            <p className="text-inverse mt-1.5 text-2xl font-extrabold">{formatNumber(totalAccounts)}</p>
          </div>
          <div>
            <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Active sessions</p>
            <p className="text-inverse mt-1.5 text-2xl font-extrabold">{sessionsQuery.isLoading ? "..." : formatNumber(activeSessions)}</p>
          </div>
          <div>
            <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Access token</p>
            <p className="text-inverse mt-1.5 text-2xl font-extrabold">{tokenExpiry ? "Active" : "Missing"}</p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Account summary">
        {isLoading
          ? Array.from({ length: 4 }).map((_, index) => <StatSkeleton key={index} />)
          : stats.map((stat, index) => (
              <article
                key={stat.label}
                className={cn("stat-card animate-fade-up", stat.tone)}
                style={{ animationDelay: `${index * 45}ms` }}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-secondary text-[0.65rem] font-extrabold uppercase tracking-[0.16em]">{stat.label}</p>
                  <span className="badge badge-outline">Live</span>
                </div>
                <p className="text-heading mt-4 text-3xl font-extrabold tracking-tight">{formatNumber(stat.value)}</p>
                <p className="text-secondary mt-2 text-xs leading-5">{stat.detail}</p>
                <Meter value={stat.meterValue} total={stat.meterTotal} tone={stat.meterTone} />
              </article>
            ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-12">
        <article className="surface-card animate-fade-up p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Directory growth</p>
              <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">Accounts over the last six days</h3>
              <p className="text-secondary mt-1 text-xs leading-5">Cumulative staff and customer records visible in the directory.</p>
            </div>
            <span className="badge badge-neutral">{formatNumber(totalAccounts)} total</span>
          </div>

          <div className="surface-muted mt-5 rounded-2xl p-3 sm:p-4">
            {isLoading ? (
              <div className="skeleton h-56 w-full rounded-xl" />
            ) : (
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="h-auto w-full"
                role="img"
                aria-label="Cumulative account growth over the last six days"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
                  const y = padding.top + plotHeight * (1 - fraction);
                  return (
                    <g key={fraction}>
                      <line
                        x1={padding.left}
                        y1={y}
                        x2={chartWidth - padding.right}
                        y2={y}
                        className="chart-grid-line"
                        strokeDasharray={fraction === 0 ? undefined : "4 6"}
                      />
                      <text x={padding.left - 8} y={y + 4} textAnchor="end" className="chart-label">
                        {Math.round(chartMax * fraction)}
                      </text>
                    </g>
                  );
                })}

                <path d={areaPath} className="chart-area-fill" />
                <path
                  d={linePath}
                  fill="none"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="chart-line-stroke"
                />

                {chartPoints.map((point, index) => (
                  <g key={index}>
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={index === chartPoints.length - 1 ? 5.5 : 4}
                      strokeWidth="2.5"
                      className={index === chartPoints.length - 1 ? "chart-last-dot" : "chart-dot-fill"}
                    >
                      <title>{`${dayLabels[index]}: ${formatNumber(point.value)} accounts`}</title>
                    </circle>
                  </g>
                ))}

                {dayLabels.map((label, index) => (
                  <text
                    key={label + index}
                    x={chartPoints[index].x}
                    y={chartHeight - 10}
                    textAnchor="middle"
                    className="chart-label"
                  >
                    {label}
                  </text>
                ))}
              </svg>
            )}
          </div>
        </article>

        <article className="surface-card animate-fade-up p-5 sm:p-6 lg:col-span-5" style={{ animationDelay: "80ms" }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Directory breakdown</p>
              <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">Who is in the workspace</h3>
              <p className="text-secondary mt-1 text-xs leading-5">Accounts grouped by role and current status.</p>
            </div>
            <span className="badge badge-success">
              <span className="status-dot status-dot-success" />
              Snapshot
            </span>
          </div>

          <div className="mt-6 space-y-5">
            {breakdown.map((item) => {
              const width = Math.max(4, Math.round((item.value / breakdownMax) * 100));
              return (
                <div key={item.label}>
                  <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                    <span className="text-heading font-bold">{item.label}</span>
                    <span className="text-secondary font-semibold">{formatNumber(item.value)}</span>
                  </div>
                  <div className="bg-lavender-light h-3 w-full overflow-hidden rounded-full">
                    <div
                      className={cn("h-full rounded-full transition-all duration-500", item.tone)}
                      style={{ width: `${item.value === 0 ? 0 : width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-lavender mt-6 flex flex-wrap gap-2 border-t pt-4">
            <span className="badge badge-neutral">Admin · {adminCount}</span>
            <span className="badge badge-neutral">Kitchen · {kitchenCount}</span>
            <span className="badge badge-neutral">Customers · {customerTotal}</span>
          </div>
        </article>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <article className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-6">
            <div>
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Staff directory</p>
              <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">Recently added staff</h3>
              <p className="text-secondary mt-1 text-xs">The newest kitchen and administrator accounts.</p>
            </div>
            <Link to="/staff" className="btn btn-secondary btn-sm">
              View all
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="table-head">
                  <th className="px-5 py-3 font-extrabold sm:px-6">Staff member</th>
                  <th className="px-4 py-3 font-extrabold">Role</th>
                  <th className="px-4 py-3 font-extrabold">Status</th>
                  <th className="px-5 py-3 font-extrabold sm:px-6">Joined</th>
                </tr>
              </thead>
              <tbody>
                {staffAllQuery.isLoading ? (
                  <TableSkeleton />
                ) : staffList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center">
                      <p className="text-heading text-sm font-extrabold">No staff records yet</p>
                      <p className="text-secondary mt-1 text-xs">Create the first staff account to populate this list.</p>
                      <Link to="/staff" className="btn btn-secondary btn-sm mt-3">
                        Open staff directory
                      </Link>
                    </td>
                  </tr>
                ) : (
                  staffList.slice(0, 5).map((member) => (
                    <tr key={member.id} className="table-row">
                      <td className="px-5 py-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "monogram h-9 w-9 text-[0.65rem]",
                              member.role === "admin" ? "monogram-dark" : "monogram-lavender",
                            )}
                          >
                            {initialsFor(member.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-heading truncate text-sm font-extrabold">{member.name}</p>
                            <p className="text-secondary truncate text-xs">{member.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn("badge", member.role === "admin" ? "badge-dark" : "badge-neutral")}>
                          {roleLabel(member.role)}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn("badge", member.disabledAt ? "badge-danger" : "badge-success")}>
                          <span className={cn("status-dot", member.disabledAt ? "status-dot-warning" : "status-dot-success")} />
                          {member.disabledAt ? "Disabled" : "Active"}
                        </span>
                      </td>
                      <td className="text-secondary px-5 py-4 text-xs sm:px-6">{formatDateOnly(member.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-6">
            <div>
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Customer directory</p>
              <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">Recently joined customers</h3>
              <p className="text-secondary mt-1 text-xs">Newest customer profiles and no-show history.</p>
            </div>
            <Link to="/customers" className="btn btn-secondary btn-sm">
              View all
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="table-head">
                  <th className="px-5 py-3 font-extrabold sm:px-6">Customer</th>
                  <th className="px-4 py-3 font-extrabold">No-shows</th>
                  <th className="px-4 py-3 font-extrabold">Status</th>
                  <th className="px-5 py-3 font-extrabold sm:px-6">Joined</th>
                </tr>
              </thead>
              <tbody>
                {customersAllQuery.isLoading ? (
                  <TableSkeleton />
                ) : customerList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center">
                      <p className="text-heading text-sm font-extrabold">No customer records yet</p>
                      <p className="text-secondary mt-1 text-xs">Customer registrations will appear here.</p>
                    </td>
                  </tr>
                ) : (
                  customerList.slice(0, 5).map((customer) => (
                    <tr key={customer.id} className="table-row">
                      <td className="px-5 py-4 sm:px-6">
                        <div className="flex items-center gap-3">
                          <span className="monogram monogram-lavender h-9 w-9 text-[0.65rem]">
                            {initialsFor(customer.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-heading truncate text-sm font-extrabold">{customer.name}</p>
                            <p className="text-secondary truncate text-xs">{customer.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn("badge", customer.noShowCount > 0 ? "badge-warning" : "badge-neutral")}>
                          {customer.noShowCount}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn("badge", customer.disabledAt ? "badge-danger" : "badge-success")}>
                          <span className={cn("status-dot", customer.disabledAt ? "status-dot-warning" : "status-dot-success")} />
                          {customer.disabledAt ? "Disabled" : "Active"}
                        </span>
                      </td>
                      <td className="text-secondary px-5 py-4 text-xs sm:px-6">{formatDateOnly(customer.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      <section className="surface-card animate-fade-up p-5 sm:p-6" style={{ animationDelay: "120ms" }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Security snapshot</p>
            <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">Your active admin session</h3>
            <p className="text-secondary mt-1 text-xs leading-5">
              A quick read on the identity, token, and refresh chain protecting this console.
            </p>
          </div>
          <Link to="/session" className="btn btn-secondary btn-sm">
            Manage session security
          </Link>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <div className="surface-muted rounded-2xl p-4">
            <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.16em]">Signed-in admin</p>
            <div className="mt-3 flex items-center gap-3">
              <span className="monogram monogram-dark h-10 w-10 text-xs">{initialsFor(user?.name ?? "Admin")}</span>
              <div className="min-w-0">
                <p className="text-heading truncate text-sm font-extrabold">{user?.name}</p>
                <p className="text-secondary truncate text-xs">{user?.email}</p>
              </div>
            </div>
            <span className="badge badge-dark mt-3">{roleLabel(user?.role)}</span>
          </div>

          <div className="surface-muted rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.16em]">Access token</p>
              <span className="badge badge-success">
                <span className="status-dot status-dot-success" />
                Active
              </span>
            </div>
            <p className="text-heading mt-3 text-sm font-extrabold">
              {tokenExpiry ? `Expires ${formatRelativeTime(tokenExpiry)}` : "Token unavailable"}
            </p>
            <p className="text-secondary mt-1 text-xs leading-5">
              {tokenExpiry ? formatDateTime(tokenExpiry) : "The in-memory access token could not be read."}
            </p>
            <p className="text-secondary mt-2 text-[0.7rem] font-semibold">Stored in memory only · never localStorage</p>
          </div>

          <div className="surface-muted rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.16em]">Refresh sessions</p>
              <span className="badge badge-neutral">Rotating</span>
            </div>
            <p className="text-heading mt-3 text-sm font-extrabold">
              {sessionsQuery.isLoading ? "Checking devices..." : `${activeSessions} active session${activeSessions === 1 ? "" : "s"}`}
            </p>
            <p className="text-secondary mt-1 text-xs leading-5">
              Each browser holds an independent 7-day refresh chain with a HttpOnly cookie.
            </p>
            <Link to="/session" className="text-heading mt-2 inline-flex text-xs font-extrabold underline underline-offset-4">
              Review active devices
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
