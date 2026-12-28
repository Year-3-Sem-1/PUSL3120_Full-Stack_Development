import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  cancelReservation,
  changeReservation,
  getMyReservations,
  type MyReservations,
  type Reservation,
} from "../api/reservations.ts";
import { BookingDetails } from "../components/BookingDetails.tsx";
import { BookingPage, Message } from "../components/BookingPage.tsx";
import { type BookingChoice, BookingSearch } from "../components/BookingSearch.tsx";
import { Button, Modal } from "../components/ui/index.ts";
import { describeError } from "../utils/format.ts";

export function ReservationsPage() {
  return (
    <BookingPage
      path="/reservations"
      title="My reservations"
      intro="You can change or cancel a booking any time before it starts."
    >
      <ReservationList />
    </BookingPage>
  );
}

function ReservationList() {
  const [mine, setMine] = useState<MyReservations | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshes, setRefreshes] = useState(0);
  const [changing, setChanging] = useState<Reservation | null>(null);
  const [cancelling, setCancelling] = useState<Reservation | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getMyReservations(controller.signal)
      .then(setMine)
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(describeError(caught));
      });
    return () => controller.abort();
  }, [refreshes]);

  if (error) return <Message text={error} />;
  if (!mine) return <Message text="Loading your reservations…" />;

  const backToList = () => {
    setChanging(null);
    setCancelling(null);
    setRefreshes((count) => count + 1);
  };

  if (changing) return <ChangeBooking reservation={changing} timezone={mine.timezone} onDone={backToList} />;

  return (
    <>
      {mine.reservations.length === 0 ? <Message text="You have no upcoming reservations." /> : null}
      <ul className="mt-6 grid gap-3">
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
                This booking has started, so it can't be changed or cancelled. Scan the QR code on your table to start.
              </p>
            )}
          </li>
        ))}
      </ul>
      <Link to="/reserve" className="btn btn-primary btn-lg mt-6 w-full sm:w-auto">
        Reserve a table
      </Link>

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
    </>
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
