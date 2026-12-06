import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  listCustomerSessions,
  listStaffSessions,
  revokeCustomerSessions,
  revokeStaffSessions,
} from "../api/admin.ts";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { describeApiError, decodeJwtClaims, formatDateTime, formatRelativeTime } from "../utils/format.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { Modal } from "./Modal.tsx";

interface SessionsModalProps {
  open: boolean;
  accountType: "staff" | "customer";
  accountId: string | null;
  accountName: string;
  onClose: () => void;
}

export function SessionsModal({
  open,
  accountType,
  accountId,
  accountName,
  onClose,
}: SessionsModalProps) {
  const queryClient = useQueryClient();
  const { accessToken } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const claims = decodeJwtClaims(accessToken);

  const sessionsQuery = useQuery({
    queryKey: ["admin", accountType, "sessions", accountId],
    queryFn: () =>
      accountType === "staff"
        ? listStaffSessions(accountId!)
        : listCustomerSessions(accountId!),
    enabled: open && Boolean(accountId),
  });

  const revokeMutation = useMutation({
    mutationFn: () =>
      accountType === "staff"
        ? revokeStaffSessions(accountId!)
        : revokeCustomerSessions(accountId!),
    onSuccess: (result) => {
      setConfirmOpen(false);
      toast.success(`Revoked ${result.revokedCount} active session${result.revokedCount === 1 ? "" : "s"}.`);
      void queryClient.invalidateQueries({ queryKey: ["admin", accountType, "sessions", accountId] });
    },
    onError: (error) => {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not revoke the sessions. Try again.";
      toast.error("Session revoke failed", { description: message });
    },
  });

  const sessions = sessionsQuery.data ?? [];

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Active refresh sessions"
        eyebrow={accountType === "staff" ? "Staff security" : "Customer security"}
        subtitle={`Signed-in devices for ${accountName}. Each browser holds an independent refresh chain.`}
        size="lg"
      >
        <div className="surface-lavender flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <div>
            <p className="text-heading text-sm font-extrabold">
              {sessionsQuery.isLoading ? "Checking sessions..." : `${sessions.length} active session${sessions.length === 1 ? "" : "s"}`}
            </p>
            <p className="text-secondary mt-0.5 text-xs">Revoking signs the account out everywhere immediately.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="badge badge-neutral">7-day rotation</span>
            <span className="badge badge-success">
              <span className="status-dot status-dot-success" />
              Live
            </span>
          </div>
        </div>

        <div className="mt-4">
          {sessionsQuery.isLoading ? (
            <div className="space-y-3" aria-label="Loading sessions">
              {[0, 1].map((row) => (
                <div key={row} className="surface-muted rounded-2xl p-4">
                  <div className="skeleton h-3 w-40" />
                  <div className="mt-3 skeleton h-3 w-full max-w-md" />
                  <div className="mt-2 skeleton h-3 w-64" />
                </div>
              ))}
            </div>
          ) : sessionsQuery.isError ? (
            <div className="alert alert-error" role="alert">
              <p className="font-bold">Unable to load records.</p>
              <p className="mt-1 text-xs leading-5">API is unavailable, Sign in again.</p>
              <button
                type="button"
                onClick={() => void sessionsQuery.refetch()}
                className="btn btn-dark btn-sm mt-3"
              >
                Try again
              </button>
            </div>
          ) : sessions.length === 0 ? (
            <div className="surface-muted rounded-2xl px-5 py-8 text-center">
              <p className="text-heading text-sm font-extrabold">No active sessions</p>
              <p className="text-secondary mx-auto mt-1.5 max-w-sm text-xs leading-5">
                Sign in again.
              </p>
            </div>
          ) : (
            <div className="max-h-[22rem] space-y-3 overflow-y-auto pr-1">
              {sessions.map((session) => {
                const isCurrent = claims?.sid === session.id;
                return (
                  <article key={session.id} className="surface-muted rounded-2xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-heading font-mono-code text-xs font-bold">
                          Session {session.id.slice(-8)}
                        </span>
                        {isCurrent ? <span className="badge badge-accent">This device</span> : null}
                      </div>
                      <span className="badge badge-success">
                        <span className="status-dot status-dot-success" />
                        Active
                      </span>
                    </div>

                    <dl className="mt-3 grid gap-x-5 gap-y-2 text-xs sm:grid-cols-2">
                      <div className="min-w-0">
                        <dt className="text-secondary font-semibold">Browser agent</dt>
                        <dd className="text-heading mt-0.5 truncate font-medium" title={session.userAgent ?? "Not recorded"}>
                          {session.userAgent ?? "Not recorded"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-secondary font-semibold">IP address</dt>
                        <dd className="text-heading mt-0.5 font-medium">{session.ipAddress ?? "Unknown"}</dd>
                      </div>
                      <div>
                        <dt className="text-secondary font-semibold">Started</dt>
                        <dd className="text-heading mt-0.5 font-medium" title={formatDateTime(session.createdAt)}>
                          {formatRelativeTime(session.createdAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-secondary font-semibold">Expires</dt>
                        <dd className="text-heading mt-0.5 font-medium" title={formatDateTime(session.expiresAt)}>
                          {formatRelativeTime(session.expiresAt)}
                        </dd>
                      </div>
                    </dl>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-lavender mt-5 flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-secondary max-w-sm text-xs leading-5">
            Revoking invalidates, Sign in again to access for this account.
          </p>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={revokeMutation.isPending || sessions.length === 0}
            className="btn btn-danger-soft shrink-0"
          >
            Revoke all sessions
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => revokeMutation.mutate()}
        pending={revokeMutation.isPending}
        title="Revoke every active session?"
        message={`This will immediately sign ${accountName} out of all browsers and devices. The account stays enabled and can sign in again later.`}
        confirmLabel="Revoke sessions"
        tone="danger"
      />
    </>
  );
}
