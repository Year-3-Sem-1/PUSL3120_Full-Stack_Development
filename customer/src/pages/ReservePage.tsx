import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import { type BookingTimes, type FreeTable, getBookingTimes, getFreeTables } from "../api/reservations.ts";
import logoUrl from "../assets/logo.webp";
import { Button } from "../components/ui/index.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { formatBookingDay, formatBookingTime } from "../utils/booking.ts";
import { describeApiError } from "../utils/format.ts";

const maxPartySize = 8;

const errorMessage = (error: unknown) => describeApiError(error instanceof ApiError ? error.code : "NETWORK_ERROR");

export function ReservePage() {
  const { status } = useAuth();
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
        {status === "authenticated" ? <BookingSearch /> : null}
      </main>
    </div>
  );
}

function BookingSearch() {
  const [booking, setBooking] = useState<BookingTimes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [partySize, setPartySize] = useState(2);

  useEffect(() => {
    const controller = new AbortController();
    getBookingTimes(controller.signal)
      .then((loaded) => {
        setBooking(loaded);
        setDate(loaded.days[0]?.date ?? "");
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(caught));
      });
    return () => controller.abort();
  }, []);

  if (error) return <Message text={error} />;
  if (!booking) return <Message text="Loading times…" />;
  if (booking.days.length === 0) return <Message text="Online booking is not open right now. Please call us instead." />;

  const times = booking.days.find((day) => day.date === date)?.times ?? [];

  return (
    <>
      <section className="surface-card mt-6 grid gap-4 p-5 sm:grid-cols-3">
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
            {booking.days.map((day) => (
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
                {formatBookingTime(time, booking.timezone)}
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
      </section>

      {startsAt ? (
        // A new key starts the list again, so tables for an earlier choice never stay on screen.
        <FreeTables key={`${startsAt} ${partySize}`} startsAt={startsAt} partySize={partySize} />
      ) : (
        <Message text="Choose a time to see the free tables." />
      )}
    </>
  );
}

function FreeTables({ startsAt, partySize }: { startsAt: string; partySize: number }) {
  const [tables, setTables] = useState<FreeTable[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getFreeTables(startsAt, partySize, controller.signal)
      .then(setTables)
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(caught));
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
          <Button size="sm" aria-label={`Choose table ${table.label}`} onClick={() => toast.info("This step is coming soon.")}>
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
