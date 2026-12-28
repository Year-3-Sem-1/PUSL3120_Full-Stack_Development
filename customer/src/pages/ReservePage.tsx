import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import {
  type BookingTimes,
  type FreeTable,
  getBookingTimes,
  getFreeTables,
  type HeldReservation,
  holdTable,
} from "../api/reservations.ts";
import logoUrl from "../assets/logo.webp";
import { ConfirmBooking } from "../components/ConfirmBooking.tsx";
import { Button } from "../components/ui/index.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { formatBookingDay, formatBookingTime, formatLocalTime } from "../utils/booking.ts";
import { describeApiError, describeError } from "../utils/format.ts";

const maxPartySize = 8;

interface Booking extends HeldReservation {
  table: FreeTable;
  date: string;
  partySize: number;
}

export function ReservePage() {
  const { status, user } = useAuth();
  if (status === "unauthenticated") return <Navigate to="/login" replace state={{ from: "/reserve" }} />;

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <header className="site-header border-lavender border-b shadow-soft">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/" aria-label="Restora home">
            <img src={logoUrl} alt="Restora" className="h-8 w-auto sm:h-9" />
          </Link>
          <Link to="/" className="btn btn-secondary btn-sm">
            Home
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="text-heading text-3xl font-extrabold tracking-tight">Reserve a table</h1>
        <p className="text-secondary mt-2 text-sm leading-6">Tables are yours for 2 hours. Book up to 2 weeks ahead.</p>
        {user ? <BookingSteps email={user.email} /> : null}
      </main>
    </div>
  );
}

function BookingSteps({ email }: { email: string }) {
  const [bookingTimes, setBookingTimes] = useState<BookingTimes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [partySize, setPartySize] = useState(2);
  const [choosingId, setChoosingId] = useState<string | null>(null);
  const [failedChoices, setFailedChoices] = useState(0);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getBookingTimes(controller.signal)
      .then((loaded) => {
        setBookingTimes(loaded);
        setDate(loaded.days[0]?.date ?? "");
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(describeError(caught));
      });
    return () => controller.abort();
  }, []);

  if (error) return <Message text={error} />;
  if (!bookingTimes) return <Message text="Loading times…" />;
  if (bookingTimes.days.length === 0) return <Message text="Online booking is not open right now. Please call us instead." />;

  const { days, timezone } = bookingTimes;
  const times = days.find((day) => day.date === date)?.times ?? [];

  const chooseTable = async (table: FreeTable) => {
    setChoosingId(table.id);
    try {
      const held = await holdTable({ tableId: table.id, startsAt, partySize });
      setBooking({ ...held, table, date, partySize });
    } catch (caught) {
      toast.error(describeError(caught));
      setFailedChoices((count) => count + 1);
    } finally {
      setChoosingId(null);
    }
  };

  if (booking) {
    return (
      <section className="surface-card mt-6 p-5 sm:p-8">
        <h2 className="text-heading text-xl font-extrabold">
          {isConfirmed ? "Your table is booked" : "Confirm your booking"}
        </h2>
        <p className="text-heading mt-3 font-bold">
          {formatBookingDay(booking.date)}, {formatBookingTime(booking.startsAt, timezone)} to{" "}
          {formatBookingTime(booking.endsAt, timezone)}
        </p>
        <p className="text-secondary text-sm">
          Table {booking.table.label} · {booking.table.hall} · {booking.partySize === 1 ? "1 guest" : `${booking.partySize} guests`}
        </p>

        {isConfirmed ? (
          <>
            <p className="alert alert-success mt-6 text-sm">
              When you arrive, scan the QR code on your table and log in with this account.
            </p>
            <Link to="/" className="btn btn-primary btn-lg mt-6 w-full">
              Back to home
            </Link>
          </>
        ) : (
          <>
            <p className="alert alert-info mt-6 text-sm">
              We are holding this table for you until {formatLocalTime(booking.heldUntil)}.
            </p>
            <ConfirmBooking
              reservationId={booking.id}
              email={email}
              onConfirmed={() => setIsConfirmed(true)}
              onBack={() => setBooking(null)}
              onExpired={() => {
                toast.error(describeApiError("HOLD_EXPIRED"));
                setBooking(null);
              }}
            />
          </>
        )}
      </section>
    );
  }

  return (
    <>
      <fieldset disabled={choosingId !== null} className="surface-card mt-6 grid gap-4 p-5 sm:grid-cols-3">
        <div>
          <label htmlFor="date" className="field-label">
            Date
          </label>
          <select
            id="date"
            className="field mt-2"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setStartsAt("");
            }}
          >
            {days.map((day) => (
              <option key={day.date} value={day.date}>
                {formatBookingDay(day.date)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="time" className="field-label">
            Time
          </label>
          <select id="time" className="field mt-2" value={startsAt} onChange={(event) => setStartsAt(event.target.value)}>
            <option value="" disabled>
              Choose a time
            </option>
            {times.map((time) => (
              <option key={time} value={time}>
                {formatBookingTime(time, timezone)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="guests" className="field-label">
            Guests
          </label>
          <select
            id="guests"
            className="field mt-2"
            value={partySize}
            onChange={(event) => setPartySize(Number(event.target.value))}
          >
            {Array.from({ length: maxPartySize }, (_, index) => index + 1).map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>
      </fieldset>

      {startsAt ? (
        // A new key starts the list again, so tables for an earlier choice never stay on screen.
        <FreeTables
          key={`${startsAt} ${partySize} ${failedChoices}`}
          startsAt={startsAt}
          partySize={partySize}
          choosingId={choosingId}
          onChoose={(table) => void chooseTable(table)}
        />
      ) : (
        <Message text="Choose a time to see the free tables." />
      )}
    </>
  );
}

interface FreeTablesProps {
  startsAt: string;
  partySize: number;
  choosingId: string | null;
  onChoose: (table: FreeTable) => void;
}

function FreeTables({ startsAt, partySize, choosingId, onChoose }: FreeTablesProps) {
  const [tables, setTables] = useState<FreeTable[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getFreeTables(startsAt, partySize, controller.signal)
      .then(setTables)
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(describeError(caught));
      });
    return () => controller.abort();
  }, [startsAt, partySize]);

  if (error) return <Message text={error} />;
  if (!tables) return <Message text="Looking for free tables…" />;
  if (tables.length === 0) return <Message text="No tables are free then. Please try another time." />;

  return (
    <ul className="mt-6 grid gap-3 sm:grid-cols-2">
      {tables.map((table) => (
        <li key={table.id} className="surface-card flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-heading font-extrabold">Table {table.label}</p>
            <p className="text-secondary text-sm">
              {table.hall} · Seats {table.capacity}
            </p>
          </div>
          <Button
            size="sm"
            aria-label={`Choose table ${table.label}`}
            loading={choosingId === table.id}
            disabled={choosingId !== null}
            onClick={() => onChoose(table)}
          >
            Choose
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Message({ text }: { text: string }) {
  return (
    <p role="status" className="text-secondary py-12 text-center text-sm">
      {text}
    </p>
  );
}
