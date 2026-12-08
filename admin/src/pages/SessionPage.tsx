import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { listStaffSessions, revokeStaffSessions } from "../api/admin.ts";
import { ApiError } from "../api/client.ts";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import {
  decodeJwtClaims,
  describeApiError,
  formatDateTime,
  formatRelativeTime,
  initialsFor,
  roleLabel,
} from "../utils/format.ts";

function SessionTableSkeleton() {
  return (
    <>
      {Array.from({ length: 3 }).map((_, index) => (
        <tr key={index} className="table-row">
          <td className="px-5 py-4">
            <div className="skeleton h-3 w-44" />
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-3 w-40" />
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-3 w-24" />
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-3 w-24" />
          </td>
          <td className="px-5 py-4">
            <div className="skeleton h-3 w-24" />
          </td>
        </tr>
      ))}
    </>
  );
}

export function SessionPage() {
  const { user, accessToken, refresh, syncCurrentUser, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [rotating, setRotating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);

  const claims = decodeJwtClaims(accessToken);
  const tokenExpiry = claims?.exp ? new Date(claims.exp * 1000).toISOString() : null;
  const minutesRemaining = claims?.exp ? Math.max(0, Math.round((claims.exp * 1000 - Date.now()) / 60_000)) : null;

  const sessionsQuery = useQuery({
    queryKey: ["admin", "staff", "sessions", user?.id],
    queryFn: () => listStaffSessions(user!.id),
    enabled: Boolean(user?.id),
  });

  const revokeMutation = useMutation({
    mutationFn: () => revokeStaffSessions(user!.id),
    onSuccess: async (result) => {
      setConfirmRevokeOpen(false);
      toast.success(`Revoked ${result.revokedCount} session${result.revokedCount === 1 ? "" : "s"}.`, {
        description: "You have been signed out of every device.",
      });
      await logout();
      navigate("/login", { replace: true });
    },
    onError: (error) => {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not revoke your sessions. Try again.";
      toast.error("Session revoke failed", { description: message });
    },
  });

  const handleRotate = async () => {
    setRotating(true);
    try {
      const ok = await refresh();
      if (ok) {
        toast.success("Refresh cookie rotated.", {
          description: "A new access token was issued and the previous refresh chain was replaced.",
        });
        void queryClient.invalidateQueries({ queryKey: ["admin", "staff", "sessions", user?.id] });
      } else {
        toast.error("Refresh token could not be rotated.", {
          description: "Your refresh session may have expired. Sign in again to continue.",
        });
      }
    } finally {
      setRotating(false);
    }
  };

  const handleSyncMe = async () => {
    setSyncing(true);
    try {
      await syncCurrentUser();
      toast.success("Profile verified against /api/auth/me.", {
        description: "The access token and server-side identity are in sync.",
      });
    } catch (error) {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not verify your profile. Try again.";
      toast.error("Profile verification failed", { description: message });
    } finally {
      setSyncing(false);
    }
  };

  const handleCopyToken = async () => {
    if (!accessToken) {
      toast.error("No access token is available to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(accessToken);
      toast.success("Access token copied to the clipboard.", {
        description: "Treat this token like a password and do not share it.",
      });
    } catch {
      toast.error("Clipboard access was blocked by the browser.");
    }
  };

  const sessions = sessionsQuery.data ?? [];
  const currentSessionId = claims?.sid;

  return (
    <div className="space-y-6">
      <section className="hero-surface animate-fade-up rounded-[1.75rem] p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge badge-on-dark">Security center</span>
              <span className="badge badge-on-dark-muted">HS256 access token</span>
            </div>
            <h2 className="text-inverse mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Session and token controls
            </h2>
            <p className="text-inverse-70 mt-2 max-w-2xl text-sm leading-6">
              Inspect the identity behind this console, review active refresh chains, and rotate or revoke access
              without leaving the workspace.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={handleRotate} disabled={rotating} className="btn btn-on-dark">
              {rotating ? "Rotating..." : "Rotate refresh token"}
            </button>
            <button type="button" onClick={handleSyncMe} disabled={syncing} className="btn btn-on-dark-outline">
              {syncing ? "Verifying..." : "Verify /api/auth/me"}
            </button>
          </div>
        </div>

        <div className="border-inverse-15 mt-6 grid gap-4 border-t pt-5 sm:grid-cols-3">
          <div>
            <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Token status</p>
            <p className="text-inverse mt-1.5 text-sm font-extrabold">
              {tokenExpiry ? `Expires in ${minutesRemaining} min` : "Unavailable"}
            </p>
          </div>
          <div>
            <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Active sessions</p>
            <p className="text-inverse mt-1.5 text-sm font-extrabold">
              {sessionsQuery.isLoading ? "Checking..." : `${sessions.length} device${sessions.length === 1 ? "" : "s"}`}
            </p>
          </div>
          <div>
            <p className="text-inverse-55 text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Role</p>
            <p className="text-inverse mt-1.5 text-sm font-extrabold">{roleLabel(user?.role)}</p>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-12">
        <article className="surface-card animate-fade-up p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Authenticated identity</p>
              <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">The admin behind this session</h3>
              <p className="text-secondary mt-1 text-xs leading-5">
                Verified by the Bearer JWT and the active refresh session check.
              </p>
            </div>
            <span className="badge badge-dark">{roleLabel(user?.role)}</span>
          </div>

          <div className="surface-lavender mt-5 flex items-center gap-3 rounded-2xl p-4">
            <span className="monogram monogram-dark h-12 w-12 text-sm">{initialsFor(user?.name ?? "Admin")}</span>
            <div className="min-w-0">
              <p className="text-heading truncate text-base font-extrabold">{user?.name}</p>
              <p className="text-secondary truncate text-xs">{user?.email}</p>
            </div>
          </div>

          <dl className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <div className="surface-muted rounded-xl px-4 py-3">
              <dt className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.14em]">Account ID</dt>
              <dd className="text-heading mt-1 break-all font-mono-code text-[0.7rem] font-semibold">{user?.id}</dd>
            </div>
            <div className="surface-muted rounded-xl px-4 py-3">
              <dt className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.14em]">Account type</dt>
              <dd className="text-heading mt-1 text-sm font-bold capitalize">{user?.accountType}</dd>
            </div>
            <div className="surface-muted rounded-xl px-4 py-3">
              <dt className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.14em]">Email</dt>
              <dd className="text-heading mt-1 truncate text-sm font-semibold">{user?.email}</dd>
            </div>
            <div className="surface-muted rounded-xl px-4 py-3">
              <dt className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.14em]">Phone</dt>
              <dd className="text-heading mt-1 text-sm font-semibold">{user?.phone ?? "Not provided"}</dd>
            </div>
          </dl>
        </article>

        <article className="surface-card animate-fade-up p-5 sm:p-6 lg:col-span-5" style={{ animationDelay: "60ms" }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">In-memory JWT</p>
              <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">Access token claims</h3>
              <p className="text-secondary mt-1 text-xs leading-5">Held in JavaScript memory, never localStorage.</p>
            </div>
            <span className="badge badge-success">
              <span className="status-dot status-dot-success" />
              Active
            </span>
          </div>

          <dl className="mt-5 space-y-2.5">
            <div className="surface-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <dt className="text-secondary text-xs font-semibold">Subject (sub)</dt>
              <dd className="text-heading break-all font-mono-code text-[0.7rem] font-semibold">{claims?.sub ?? "-"}</dd>
            </div>
            <div className="surface-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <dt className="text-secondary text-xs font-semibold">Session (sid)</dt>
              <dd className="text-heading break-all font-mono-code text-[0.7rem] font-semibold">{claims?.sid ?? "-"}</dd>
            </div>
            <div className="surface-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <dt className="text-secondary text-xs font-semibold">Account (act)</dt>
              <dd className="text-heading font-mono-code text-[0.7rem] font-semibold">{claims?.act ?? "-"}</dd>
            </div>
            <div className="surface-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <dt className="text-secondary text-xs font-semibold">Issuer / audience</dt>
              <dd className="text-heading text-right font-mono-code text-[0.68rem] font-semibold">
                {claims?.iss ?? "-"} / {claims?.aud ?? "-"}
              </dd>
            </div>
            <div className="surface-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <dt className="text-secondary text-xs font-semibold">Expires at</dt>
              <dd className="text-heading text-right text-[0.7rem] font-semibold">
                {tokenExpiry ? formatDateTime(tokenExpiry) : "-"}
              </dd>
            </div>
          </dl>

          <button type="button" onClick={handleCopyToken} className="btn btn-secondary btn-sm mt-4 w-full">
            Copy access token
          </button>
        </article>
      </section>

      <section className="surface-card animate-fade-up overflow-hidden" style={{ animationDelay: "90ms" }}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-6">
          <div>
            <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.18em]">Active refresh chains</p>
            <h3 className="text-heading mt-1 text-lg font-extrabold tracking-tight">Your signed-in devices</h3>
            <p className="text-secondary mt-1 text-xs leading-5">
              Each browser login holds an independent 7-day rotating refresh chain.
            </p>
          </div>
          <button
            type="button"
            disabled={revokeMutation.isPending || sessions.length === 0}
            onClick={() => setConfirmRevokeOpen(true)}
            className="btn btn-danger-soft"
          >
            Revoke all &amp; sign out
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead>
              <tr className="table-head">
                <th className="px-5 py-3.5 font-extrabold">Session</th>
                <th className="px-4 py-3.5 font-extrabold">Browser agent</th>
                <th className="px-4 py-3.5 font-extrabold">IP address</th>
                <th className="px-4 py-3.5 font-extrabold">Started</th>
                <th className="px-5 py-3.5 font-extrabold">Expires</th>
              </tr>
            </thead>
            <tbody>
              {sessionsQuery.isLoading ? (
                <SessionTableSkeleton />
              ) : sessionsQuery.isError ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8">
                    <div className="alert alert-error" role="alert">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-extrabold">We could not load your active sessions.</p>
                          <p className="mt-1 text-xs leading-5">Check the API connection, then try again.</p>
                        </div>
                        <button type="button" onClick={() => void sessionsQuery.refetch()} className="btn btn-dark btn-sm shrink-0">
                          Try again
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center">
                    <p className="text-heading text-sm font-extrabold">No active refresh sessions</p>
                    <p className="text-secondary mx-auto mt-1 max-w-sm text-xs leading-5">
                      Your next sign-in will create a new refresh chain.
                    </p>
                  </td>
                </tr>
              ) : (
                sessions.map((session) => {
                  const isCurrent = currentSessionId === session.id;
                  return (
                    <tr key={session.id} className={cn("table-row", isCurrent && "bg-primary-soft")}>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-heading break-all font-mono-code text-[0.7rem] font-semibold">
                            {session.id}
                          </span>
                          {isCurrent ? <span className="badge badge-accent">This device</span> : null}
                        </div>
                      </td>
                      <td className="text-secondary max-w-xs truncate px-4 py-4 text-xs" title={session.userAgent ?? "Not recorded"}>
                        {session.userAgent ?? "Not recorded"}
                      </td>
                      <td className="text-heading px-4 py-4 text-xs font-semibold">{session.ipAddress ?? "Unknown"}</td>
                      <td className="text-secondary px-4 py-4 text-xs" title={formatDateTime(session.createdAt)}>
                        {formatRelativeTime(session.createdAt)}
                      </td>
                      <td className="text-secondary px-5 py-4 text-xs" title={formatDateTime(session.expiresAt)}>
                        {formatRelativeTime(session.expiresAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-label="Session security policies">
        {[
          {
            code: "01",
            title: "In-memory access token",
            description: "The JWT is held in JavaScript memory and cleared on refresh, so it never persists in localStorage.",
          },
          {
            code: "02",
            title: "Rotating refresh cookie",
            description: "A HttpOnly, same-site cookie rotates on every refresh and is scoped to the auth API path.",
          },
          {
            code: "03",
            title: "Revoke on demand",
            description: "Disabling an account, changing its role, or resetting a password revokes every refresh chain.",
          },
        ].map((item, index) => (
          <article
            key={item.code}
            className="surface-card animate-fade-up p-5"
            style={{ animationDelay: `${120 + index * 45}ms` }}
          >
            <span className="nav-code">{item.code}</span>
            <h4 className="text-heading mt-3 text-sm font-extrabold">{item.title}</h4>
            <p className="text-secondary mt-1.5 text-xs leading-5">{item.description}</p>
          </article>
        ))}
      </section>

      <ConfirmDialog
        open={confirmRevokeOpen}
        onClose={() => setConfirmRevokeOpen(false)}
        onConfirm={() => revokeMutation.mutate()}
        pending={revokeMutation.isPending}
        title="Revoke every session and sign out?"
        message="Every browser and device signed in to this admin account will be signed out immediately, including this one. You will return to the login screen."
        confirmLabel="Revoke and sign out"
        tone="danger"
      />
    </div>
  );
}
