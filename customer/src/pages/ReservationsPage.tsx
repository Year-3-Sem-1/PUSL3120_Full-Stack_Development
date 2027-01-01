import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { getMyActiveSession, type ActiveTableSession } from "../api/qr.ts";
import {
  cancelReservation,
  changeReservation,
  getMyReservations,
  type MyReservations,
  type Reservation,
} from "../api/reservations.ts";
import {
  deleteTakeawayReceipt,
  deleteTakeawaySession,
  getMyTakeaways,
  type ActiveTakeawaySummary,
  type MyTakeawaysResponse,
  type TakeawayReceipt,
} from "../api/takeaway.ts";
import { BookingDetails } from "../components/BookingDetails.tsx";
import { BookingPage, Message } from "../components/BookingPage.tsx";
import { type BookingChoice, BookingSearch } from "../components/BookingSearch.tsx";
import { TakeawayReceiptCard } from "../components/TakeawayReceiptCard.tsx";
import { Badge, Button, Modal } from "../components/ui/index.ts";
import { formatLocalTime } from "../utils/booking.ts";
import { copyToClipboard, describeError, formatPrice } from "../utils/format.ts";

export function ReservationsPage() {
  return (
    <BookingPage
      path="/reservations"
      title="Reservations & Orders"
      intro="Manage your table bookings, ongoing dine-in session, and takeaway orders."
    >
      <ReservationsAndOrders />
    </BookingPage>
  );
}

function ReservationsAndOrders() {
  const [mine, setMine] = useState<MyReservations | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveTableSession | null>(null);
  const [takeaways, setTakeaways] = useState<MyTakeawaysResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshes, setRefreshes] = useState(0);
  const [changing, setChanging] = useState<Reservation | null>(null);
  const [cancelling, setCancelling] = useState<Reservation | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<TakeawayReceipt | null>(null);
  const [deletingSession, setDeletingSession] = useState<ActiveTakeawaySummary | null>(null);
  const [deletingReceipt, setDeletingReceipt] = useState<TakeawayReceipt | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getMyReservations(controller.signal),
      getMyActiveSession(controller.signal).catch(() => null),
      getMyTakeaways(controller.signal).catch(() => ({ activeSessions: [], orders: [] })),
    ])
      .then(([reservationsData, ongoing, takeawayData]) => {
        setMine(reservationsData);
        setActiveSession(ongoing);
        setTakeaways(takeawayData);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(describeError(caught));
      });
    return () => controller.abort();
  }, [refreshes]);

  if (error) return <Message text={error} />;
  if (!mine) return <Message text="Loading your reservations and orders…" />;

  const backToList = () => {
    setChanging(null);
    setCancelling(null);
    setDeletingSession(null);
    setDeletingReceipt(null);
    setRefreshes((count) => count + 1);
  };

  if (changing) return <ChangeBooking reservation={changing} timezone={mine.timezone} onDone={backToList} />;

  const activeTakeaways = takeaways?.activeSessions ?? [];
  const takeawayOrders = takeaways?.orders ?? [];

  const copyTakeawayLink = async (code: string) => {
    const link = `${window.location.origin}/takeaway/${code}`;
    const ok = await copyToClipboard(link);
    if (ok) toast.success("Takeaway invite link copied!");
    else toast.info(link);
  };

  return (
    <div className="space-y-10">
      {activeSession ? <OngoingSessionCard session={activeSession} /> : null}

      {/* TAKEAWAY SECTION */}
      <section aria-label="Takeaway orders" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-heading text-xl font-extrabold tracking-tight">Takeaway Orders</h2>
          <Link to="/takeaway" className="btn btn-primary btn-sm">
            Start Takeaway Order
          </Link>
        </div>

        {activeTakeaways.length > 0 ? (
          <ul className="mt-4 grid gap-3" aria-label="Active takeaway sessions">
            {activeTakeaways.map((session) => (
              <li
                key={session.code}
                className="hero-surface flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge badge-on-dark">Open takeaway</span>
                    <span className="badge badge-on-dark-muted">
                      {session.participantCount} {session.participantCount === 1 ? "person" : "people"}
                    </span>
                  </div>
                  <p className="text-inverse mt-2 text-lg font-extrabold tabular-nums">
                    {session.itemCount} {session.itemCount === 1 ? "item" : "items"} ·{" "}
                    {formatPrice(session.totalAmountLkr)}
                  </p>
                  <p className="text-inverse-70 mt-0.5 text-xs">
                    {session.isHost ? "You are the host" : `Hosted by ${session.hostName}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void copyTakeawayLink(session.code)}>
                    Copy link
                  </Button>
                  <Link to={`/takeaway/${session.code}`} className="btn btn-primary btn-sm">
                    Return to Order
                  </Link>
                  <button
                    type="button"
                    aria-label={session.isHost ? "Delete open takeaway session" : "Leave takeaway session"}
                    title={session.isHost ? "Delete session" : "Leave session"}
                    onClick={() => setDeletingSession(session)}
                    className="btn btn-secondary btn-sm px-2.5"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {takeawayOrders.length > 0 ? (
          <ul className="mt-4 grid gap-3" aria-label="Past takeaway orders">
            {takeawayOrders.map((order) => (
              <li
                key={order.id}
                className="surface-card flex flex-wrap items-center justify-between gap-4 p-5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="dark">{order.pickupCode}</Badge>
                    <Badge variant="neutral">{order.status}</Badge>
                  </div>
                  <p className="text-heading mt-2 text-base font-extrabold tabular-nums">
                    {formatPrice(order.totalAmountLkr)} · {order.items.reduce((sum, i) => sum + i.quantity, 0)} items
                  </p>
                  <p className="text-secondary mt-0.5 text-xs">
                    {new Intl.DateTimeFormat("en-US", {
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(new Date(order.createdAt))}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setViewingReceipt(order)}>
                    View Receipt
                  </Button>
                  <button
                    type="button"
                    aria-label={`Delete receipt ${order.pickupCode}`}
                    title="Delete receipt"
                    onClick={() => setDeletingReceipt(order)}
                    className="btn btn-outline btn-sm px-2.5"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : activeTakeaways.length === 0 ? (
          <p className="surface-muted text-secondary mt-4 rounded-2xl p-6 text-center text-sm">
            No takeaway orders yet.
          </p>
        ) : null}
      </section>

      {/* TABLE RESERVATIONS SECTION */}
      <section aria-label="Table reservations">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-heading text-xl font-extrabold tracking-tight">Table Reservations</h2>
          <Link to="/reserve" className="btn btn-primary btn-sm">
            Reserve a table
          </Link>
        </div>

        {mine.reservations.length === 0 ? (
          <p className="surface-muted text-secondary mt-4 rounded-2xl p-6 text-center text-sm">
            You have no upcoming reservations.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3">
            {mine.reservations.map((reservation) => (
              <li key={reservation.id} className="surface-card flex flex-wrap items-center justify-between gap-4 p-5">
                <BookingDetails {...reservation} timezone={mine.timezone} />
                {reservation.canChange ? (
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setChanging(reservation)}>
                      Change
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setCancelling(reservation)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <p className="text-secondary max-w-xs text-sm">
                    This booking has started, so it can't be changed or cancelled. Scan the QR code on your table to
                    start.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {cancelling ? (
        <ConfirmModal
          title="Cancel this booking?"
          confirmLabel="Yes, cancel it"
          backLabel="Keep my booking"
          doneMessage="Your booking is cancelled."
          action={() => cancelReservation(cancelling.id)}
          onDone={backToList}
          onFailed={backToList}
          onClose={() => setCancelling(null)}
        >
          <BookingDetails {...cancelling} timezone={mine.timezone} />
        </ConfirmModal>
      ) : null}

      {deletingSession ? (
        <ConfirmModal
          title={deletingSession.isHost ? "Delete pending takeaway?" : "Leave takeaway session?"}
          confirmLabel={deletingSession.isHost ? "Yes, delete" : "Yes, leave"}
          backLabel="Cancel"
          doneMessage={deletingSession.isHost ? "Pending takeaway deleted." : "Left takeaway session."}
          action={() => deleteTakeawaySession(deletingSession.code)}
          onDone={backToList}
          onFailed={backToList}
          onClose={() => setDeletingSession(null)}
        >
          <p className="text-secondary text-sm leading-6">
            {deletingSession.isHost
              ? `This will discard your open takeaway session (${deletingSession.itemCount} items · ${formatPrice(deletingSession.totalAmountLkr)}).`
              : `You will be removed from ${deletingSession.hostName}'s takeaway session.`}
          </p>
        </ConfirmModal>
      ) : null}

      {deletingReceipt ? (
        <ConfirmModal
          title="Remove this receipt?"
          confirmLabel="Yes, remove"
          backLabel="Cancel"
          doneMessage="Receipt removed from your list."
          action={() => deleteTakeawayReceipt(deletingReceipt.id)}
          onDone={backToList}
          onFailed={backToList}
          onClose={() => setDeletingReceipt(null)}
        >
          <p className="text-secondary text-sm leading-6">
            Remove receipt <span className="text-heading font-extrabold">{deletingReceipt.pickupCode}</span> (
            {formatPrice(deletingReceipt.totalAmountLkr)}) from your orders list?
          </p>
        </ConfirmModal>
      ) : null}

      <Modal
        open={Boolean(viewingReceipt)}
        title="Takeaway Receipt"
        size="md"
        onClose={() => setViewingReceipt(null)}
      >
        {viewingReceipt ? <TakeawayReceiptCard receipt={viewingReceipt} /> : null}
      </Modal>
    </div>
  );
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function OngoingSessionCard({ session }: { session: ActiveTableSession }) {
  return (
    <section
      aria-label="Ongoing table session"
      className="hero-surface mt-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5 sm:p-6"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge badge-on-dark">Ongoing session</span>
          <span className="badge badge-on-dark-muted">
            {session.visitType === "reservation" ? "Reservation" : "Dine-in"}
          </span>
          <span className="badge badge-on-dark-muted">Round {session.currentRound}</span>
          {session.cartStatus === "in-checkout" ? <span className="badge badge-warning">In checkout</span> : null}
        </div>
        <h2 className="text-inverse mt-3 text-xl font-extrabold tracking-tight">
          Table {session.tableLabel} · {session.hall}
        </h2>
        <p className="text-inverse-70 mt-1 text-sm">
          {session.isHost ? "Host" : "Joined guest"} · {session.partySize}{" "}
          {session.partySize === 1 ? "person" : "people"} · {session.itemCount}{" "}
          {session.itemCount === 1 ? "item" : "items"} in cart
          {session.visitType === "reservation" ? ` · Until ${formatLocalTime(session.endsAt)}` : ""}
        </p>
      </div>
      <Link to={`/t/${session.qrToken}`} className="btn btn-primary btn-md w-full shrink-0 sm:w-auto">
        Return to Table
      </Link>
    </section>
  );
}

interface ChangeBookingProps {
  reservation: Reservation;
  timezone: string;
  onDone: () => void;
}

function ChangeBooking({ reservation, timezone, onDone }: ChangeBookingProps) {
  const [choice, setChoice] = useState<BookingChoice | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [failures, setFailures] = useState(0);

  return (
    <>
      <section className="surface-card mt-6 flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="field-label mb-2">Your booking now</p>
          <BookingDetails {...reservation} timezone={timezone} />
        </div>
        <Button size="sm" variant="secondary" onClick={onDone}>
          Keep it as it is
        </Button>
      </section>

      <BookingSearch
        key={failures}
        initial={choice ?? reservation}
        current={reservation}
        onChoose={(chosen) => {
          setChoice(chosen);
          setIsAsking(true);
        }}
      />

      {choice && isAsking ? (
        <ConfirmModal
          title="Change your booking to this?"
          confirmLabel="Save change"
          backLabel="Go back"
          doneMessage="Your booking is changed."
          action={() =>
            changeReservation(reservation.id, {
              tableId: choice.table.id,
              startsAt: choice.startsAt,
              partySize: choice.partySize,
            })
          }
          onDone={onDone}
          onFailed={() => {
            setIsAsking(false);
            setFailures((count) => count + 1);
          }}
          onClose={() => setIsAsking(false)}
        >
          <BookingDetails {...choice} />
        </ConfirmModal>
      ) : null}
    </>
  );
}

interface ConfirmModalProps {
  title: string;
  confirmLabel: string;
  backLabel: string;
  doneMessage: string;
  action: () => Promise<void>;
  onDone: () => void;
  onFailed: () => void;
  onClose: () => void;
  children: ReactNode;
}

function ConfirmModal(props: ConfirmModalProps) {
  const [isSaving, setIsSaving] = useState(false);

  const confirm = async () => {
    setIsSaving(true);
    try {
      await props.action();
      toast.success(props.doneMessage);
      props.onDone();
    } catch (caught) {
      toast.error(describeError(caught));
      props.onFailed();
    }
  };

  return (
    <Modal open title={props.title} size="sm" onClose={props.onClose}>
      {props.children}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button loading={isSaving} onClick={() => void confirm()}>
          {props.confirmLabel}
        </Button>
        <Button variant="secondary" disabled={isSaving} onClick={props.onClose}>
          {props.backLabel}
        </Button>
      </div>
    </Modal>
  );
}
