import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import type { FloorTable, SplitMode } from "../../types/liveFloors.ts";
import { cn } from "../../utils/cn.ts";
import { initialsFor } from "../../utils/format.ts";
import {
  AlertTriangleIcon,
  CalendarIcon,
  CartIcon,
  CloseIcon,
  CopyIcon,
  EditIcon,
  LockIcon,
  StoreIcon,
  TagIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
  WalkInIcon,
} from "./FloorIcons.tsx";
import {
  HALL_LABELS,
  SPLIT_MODE_LABELS,
  TABLE_STATUS_CONFIG,
  formatLkr,
  getSessionRemainingLkr,
  getSessionTotalLkr,
} from "./statusConfig.ts";

const formatClock = (date: string) =>
  new Date(date).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

interface TableInspectorDrawerProps {
  table: FloorTable | null;
  modalOpen: boolean;
  onClose: () => void;
  onChangeSplitMode: (tableId: string, splitMode: SplitMode) => void;
  onRequestForceClose: (table: FloorTable) => void;
  onEditTable: (table: FloorTable) => void;
  onSeatReservation: (table: FloorTable) => void;
  onReleaseReservation: (table: FloorTable) => void;
  onMarkReady: (table: FloorTable) => void;
  onStartWalkIn: (table: FloorTable, hostName: string, partySize: number) => void;
  onToggleActive: (table: FloorTable, nextActive: boolean) => void;
  onRequestDeleteTable: (table: FloorTable) => void;
}

export function TableInspectorDrawer({
  table,
  modalOpen,
  onClose,
  onChangeSplitMode,
  onRequestForceClose,
  onEditTable,
  onSeatReservation,
  onReleaseReservation,
  onMarkReady,
  onStartWalkIn,
  onToggleActive,
  onRequestDeleteTable,
}: TableInspectorDrawerProps) {
  const [walkInHost, setWalkInHost] = useState("");
  const [walkInPartySize, setWalkInPartySize] = useState(() =>
    String(Math.min(2, table?.capacity ?? 2)),
  );

  useEffect(() => {
    if (!table || modalOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [table, modalOpen, onClose]);

  if (!table) return null;

  const hallInfo = HALL_LABELS[table.hallType];
  const statusStyle = TABLE_STATUS_CONFIG[table.status];
  const session = table.session;
  const totalLkr = getSessionTotalLkr(session);
  const remainingLkr = getSessionRemainingLkr(session);
  const paidPercent = totalLkr > 0 ? Math.min(100, Math.round(((session?.paidLkr ?? 0) / totalLkr) * 100)) : 0;

  const handleCopyPin = async (pin: string) => {
    try {
      await navigator.clipboard.writeText(pin);
      toast.success(`Copied Join PIN ${pin}`);
    } catch {
      toast.info(`Join PIN: ${pin}`);
    }
  };

  const handleWalkInSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedHost = walkInHost.trim();
    if (trimmedHost.length < 2) {
      toast.error("Enter a host name (at least 2 characters).");
      return;
    }
    const parsedSize = Math.max(1, Math.min(table.capacity, Number.parseInt(walkInPartySize, 10) || 1));
    onStartWalkIn(table, trimmedHost, parsedSize);
    setWalkInHost("");
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Table ${table.label} inspector`}
    >
      <button
        type="button"
        aria-label="Close table inspector"
        onClick={onClose}
        className="modal-overlay fixed inset-0 transition-opacity"
      />

      <aside className="animate-fade-up relative z-10 flex h-full w-full max-w-md flex-col border-l border-lavender bg-surface shadow-2xl">
        {/* Session Header */}
        <header className="hero-surface px-5 py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="bg-inverse-12 border-inverse-20 flex h-10 w-10 items-center justify-center rounded-xl border text-inverse">
                <StoreIcon className="h-5 w-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-inverse text-lg font-extrabold tracking-tight">Table {table.label}</h2>
                  <span className="badge badge-on-dark">
                    <span className={cn("status-dot", statusStyle.dotClass)} />
                    {statusStyle.label}
                  </span>
                </div>
                <p className="text-inverse-70 mt-0.5 text-xs font-medium">
                  {hallInfo.name} · {table.capacity} Pax Capacity
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onEditTable(table)}
                aria-label={`Edit Table ${table.label}`}
                title="Edit Table"
                className="bg-inverse-10 hover:bg-inverse-12 flex h-8 w-8 items-center justify-center rounded-lg text-inverse transition-colors"
              >
                <EditIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close inspector"
                className="bg-inverse-10 hover:bg-inverse-12 flex h-8 w-8 items-center justify-center rounded-lg text-inverse transition-colors"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <span className="badge badge-on-dark-muted">
              {table.hallType === "walk-in" ? (
                <WalkInIcon className="h-3 w-3" />
              ) : (
                <CalendarIcon className="h-3 w-3" />
              )}
              {hallInfo.shortName}
            </span>

            {session ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyPin(session.joinPin)}
                  title="Copy 4-Digit Join PIN"
                  className="badge badge-on-dark hover:bg-inverse-12 transition-colors"
                >
                  <LockIcon className="h-3 w-3" />
                  <span>
                    Join PIN: <span className="font-mono-code">{session.joinPin}</span>
                  </span>
                  <CopyIcon className="h-3 w-3 opacity-80" />
                </button>
                <span className="badge badge-on-dark-muted">
                  <TagIcon className="h-3 w-3" />
                  {session.visitType === "reservation" ? "Reservation" : "Walk-In"}
                </span>
              </>
            ) : table.upcomingReservation ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyPin(table.upcomingReservation!.joinPin)}
                  title="Copy 4-Digit Join PIN"
                  className="badge badge-on-dark hover:bg-inverse-12 transition-colors"
                >
                  <LockIcon className="h-3 w-3" />
                  <span>
                    Join PIN: <span className="font-mono-code">{table.upcomingReservation.joinPin}</span>
                  </span>
                  <CopyIcon className="h-3 w-3 opacity-80" />
                </button>
                <span className="badge badge-on-dark-muted">
                  <TagIcon className="h-3 w-3" />
                  Reservation
                </span>
              </>
            ) : null}
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {session ? (
            <>
              {/* Group Members */}
              <section>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UsersIcon className="h-4 w-4 text-heading" />
                    <h3 className="text-heading text-sm font-extrabold">
                      Group Members ({session.groupMembers.length})
                    </h3>
                  </div>
                  <span className="text-secondary text-[0.7rem] font-bold">
                    {session.groupMembers.length}/{table.capacity} seats filled
                  </span>
                </div>

                <ul className="mt-3 space-y-2">
                  {session.groupMembers.map((member) => (
                    <li
                      key={member.id}
                      className="surface-muted flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "monogram h-8 w-8 text-[0.65rem]",
                            member.isHost ? "monogram-accent" : "monogram-lavender",
                          )}
                        >
                          {initialsFor(member.name)}
                        </span>
                        <span className="text-heading truncate text-sm font-bold">{member.name}</span>
                      </div>

                      {member.isHost ? <span className="badge badge-dark">Host</span> : null}
                    </li>
                  ))}
                </ul>
              </section>

              {/* Live Cart & Checkout */}
              <section className="border-t border-lavender pt-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CartIcon className="h-4 w-4 text-heading" />
                    <h3 className="text-heading text-sm font-extrabold">Live Cart &amp; Checkout</h3>
                  </div>
                  <span className="badge badge-neutral">Round {session.currentRound}</span>
                </div>

                <div className="surface-muted mt-3 rounded-2xl p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-secondary text-xs font-extrabold uppercase tracking-[0.14em]">
                      Round Subtotal
                    </span>
                    <span className="text-heading text-lg font-extrabold tabular-nums">
                      {formatLkr(totalLkr)}
                    </span>
                  </div>

                  {session.items.length === 0 ? (
                    <p className="text-secondary mt-3 border-b border-lavender pb-3 text-xs">
                      No items ordered in this round yet.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2 border-b border-lavender pb-3">
                      {session.items.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="text-heading truncate font-semibold">{item.name}</span>
                            <span className="badge badge-outline px-1.5 py-0.5 text-[0.62rem]">
                              ×{item.quantity}
                            </span>
                          </div>
                          <span className="text-heading shrink-0 font-bold tabular-nums">
                            {formatLkr(item.quantity * item.unitPriceLkr)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <label htmlFor="inspector-split-mode" className="text-secondary text-xs font-bold">
                      Split Mode
                    </label>
                    <select
                      id="inspector-split-mode"
                      value={session.splitMode}
                      onChange={(event) => onChangeSplitMode(table.id, event.target.value as SplitMode)}
                      className="rounded-xl border border-lavender bg-surface px-3 py-1.5 text-xs font-bold text-heading focus:border-primary focus:outline-none"
                    >
                      {(Object.keys(SPLIT_MODE_LABELS) as SplitMode[]).map((mode) => (
                        <option key={mode} value={mode}>
                          {SPLIT_MODE_LABELS[mode]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-lavender pt-3 text-xs">
                    <div className="bg-lavender h-1.5 w-full overflow-hidden rounded-full">
                      <div
                        className="bar-primary h-full rounded-full transition-all duration-300"
                        style={{ width: `${paidPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-secondary font-semibold">Paid ({paidPercent}%)</span>
                      <span className="text-heading font-bold tabular-nums">{formatLkr(session.paidLkr)}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-heading font-extrabold">Remaining</span>
                      <span className="text-heading font-extrabold tabular-nums">{formatLkr(remainingLkr)}</span>
                    </div>
                  </div>
                </div>
              </section>
            </>
          ) : table.status === "cleaning" ? (
            <section className="surface-muted rounded-2xl p-5 text-center">
              <p className="text-heading text-sm font-extrabold">Table is being cleaned</p>
              <p className="text-secondary mt-1.5 text-xs leading-5">
                {table.cleaningUntil ? `Ready at ${formatClock(table.cleaningUntil)}. ` : ""}
                Its screen shows a new QR code after that.
              </p>
              {table.upcomingReservation ? (
                <p className="text-heading mt-2 text-xs font-bold">
                  Next: {table.upcomingReservation.hostName} at {table.upcomingReservation.time}
                </p>
              ) : null}
              <button type="button" onClick={() => onMarkReady(table)} className="btn btn-primary btn-sm mt-4">
                Mark Ready
              </button>
            </section>
          ) : table.upcomingReservation ? (
            <section className="surface-lavender rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-heading text-[0.68rem] font-extrabold uppercase tracking-[0.16em]">
                  Upcoming Reservation
                </p>
                <span className="badge badge-warning">{table.upcomingReservation.time}</span>
              </div>

              <div className="mt-3 space-y-2.5 rounded-xl border border-lavender bg-surface p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-secondary inline-flex items-center gap-1.5 font-semibold">
                    <UserIcon className="h-3.5 w-3.5" />
                    Host Guest
                  </span>
                  <span className="text-heading font-extrabold">{table.upcomingReservation.hostName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-secondary font-semibold">Party Size</span>
                  <span className="text-heading font-extrabold">{table.upcomingReservation.partySize} Pax</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onReleaseReservation(table)}
                  className="btn btn-secondary btn-sm"
                >
                  Release Hold
                </button>
                <button
                  type="button"
                  onClick={() => onSeatReservation(table)}
                  className="btn btn-primary btn-sm"
                >
                  Mark Seated
                </button>
              </div>
            </section>
          ) : table.status === "inactive" ? (
            <section className="surface-muted rounded-2xl p-5 text-center">
              <p className="text-heading text-sm font-extrabold">Table is inactive</p>
              <p className="text-secondary mt-1.5 text-xs leading-5">
                This table is currently disabled and excluded from customer QR check-ins and reservations.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleActive(table, true)}
                  className="btn btn-primary btn-sm"
                >
                  Activate Table
                </button>
                <button
                  type="button"
                  onClick={() => onEditTable(table)}
                  className="btn btn-secondary btn-sm"
                >
                  Edit Table
                </button>
              </div>
            </section>
          ) : (
            <section className="space-y-4">
              <div className="surface-muted rounded-2xl p-4">
                <p className="text-heading text-sm font-extrabold">Table is Free</p>
                <p className="text-secondary mt-1 text-xs leading-5">
                  No active session on Table {table.label}. Start a walk-in session below or wait for guests to scan the tabletop QR.
                </p>
              </div>

              <form onSubmit={handleWalkInSubmit} className="surface-card space-y-3 rounded-2xl p-4">
                <p className="text-heading text-xs font-extrabold uppercase tracking-[0.14em]">
                  Quick Seat Walk-In
                </p>
                <div>
                  <label htmlFor="walkin-host-name" className="field-label">
                    Host Name
                  </label>
                  <input
                    id="walkin-host-name"
                    type="text"
                    value={walkInHost}
                    onChange={(event) => setWalkInHost(event.target.value)}
                    placeholder="e.g. Kavindu"
                    className="field mt-1.5"
                  />
                </div>
                <div>
                  <label htmlFor="walkin-party-size" className="field-label">
                    Party Size (1–{table.capacity} Pax)
                  </label>
                  <input
                    id="walkin-party-size"
                    type="number"
                    min={1}
                    max={table.capacity}
                    value={walkInPartySize}
                    onChange={(event) => setWalkInPartySize(event.target.value)}
                    className="field mt-1.5"
                  />
                </div>
                <button type="submit" className="btn btn-primary w-full">
                  Seat Walk-In Party
                </button>
              </form>
            </section>
          )}
        </div>

        {/* Footer Actions */}
        {session ? (
          <footer className="border-t border-lavender bg-surface p-5">
            <button
              type="button"
              onClick={() => onRequestForceClose(table)}
              className="btn btn-danger-soft w-full py-3"
            >
              <AlertTriangleIcon className="h-4 w-4" />
              Force Close Session
            </button>
            <p className="text-secondary mt-2 text-center text-[0.7rem]">
              Override to free Table {table.label} if guests depart without ending their session.
            </p>
          </footer>
        ) : (
          <footer className="border-t border-lavender bg-surface p-5">
            <button
              type="button"
              onClick={() => onRequestDeleteTable(table)}
              className="btn btn-danger-soft w-full py-2.5"
            >
              <TrashIcon className="h-4 w-4" />
              Delete Table {table.label}
            </button>
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  );
}
