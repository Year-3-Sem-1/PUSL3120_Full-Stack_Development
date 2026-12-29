import { useEffect, useState } from "react";
import { toast } from "sonner";
import { type BookingTimes, type FreeTable, getBookingTimes, getFreeTables } from "../api/reservations.ts";
import { ApiError } from "../api/client.ts";
import { useLiveChanges } from "../hooks/useLiveChanges.ts";
import { formatBookingDay, formatBookingTime, updateTables } from "../utils/booking.ts";
import { describeError } from "../utils/format.ts";
import { Message } from "./BookingPage.tsx";
import { Badge, Button } from "./ui/index.ts";

const maxPartySize = 8;

export interface BookingChoice {
  table: FreeTable;
  startsAt: string;
  partySize: number;
  timezone: string;
}

/** The booking being changed. */
export interface CurrentBooking {
  id: string;
  table: FreeTable | null;
  startsAt: string;
  partySize: number;
}

interface BookingSearchProps {
  /** What is selected at first. */
  initial?: { startsAt: string; partySize: number };
  current?: CurrentBooking;
  /** If this fails, the customer sees why and the list of tables is refreshed. */
  onChoose: (choice: BookingChoice) => Promise<void> | void;
}

export function BookingSearch({ initial, current, onChoose }: BookingSearchProps) {
  const [bookingTimes, setBookingTimes] = useState<BookingTimes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [startsAt, setStartsAt] = useState(initial?.startsAt ?? "");
  const [partySize, setPartySize] = useState(initial?.partySize ?? 2);
  const [choosingId, setChoosingId] = useState<string | null>(null);
  const [failedChoices, setFailedChoices] = useState(0);
  const tableChanges = useLiveChanges("table:changed");

  useEffect(() => {
    const controller = new AbortController();
    getBookingTimes(controller.signal)
      .then(setBookingTimes)
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(describeError(caught));
      });
    return () => controller.abort();
  }, []);

  if (error) return <Message text={error} />;
  if (!bookingTimes) return <Message text="Loading times…" />;
  if (bookingTimes.days.length === 0) return <Message text="Online booking is not open right now. Please call us instead." />;

  const { days, timezone } = bookingTimes;
  const selectedDay =
    days.find((day) => day.date === date) ?? days.find((day) => day.times.includes(startsAt)) ?? days[0];
  const { times } = selectedDay;
  // The time may have passed since it was chosen.
  const selectedTime = times.includes(startsAt) ? startsAt : "";

  const chooseTable = async (table: FreeTable) => {
    setChoosingId(table.id);
    try {
      await onChoose({ table, startsAt, partySize, timezone });
    } catch (caught) {
      toast.error(describeError(caught));
      setFailedChoices((count) => count + 1);
    } finally {
      setChoosingId(null);
    }
  };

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
            value={selectedDay.date}
            onChange={(event) => {
              setDate(event.target.value);
              setStartsAt("");
            }}
          >
            {days.map((day) => (
              <option key={day.date} value={day.date}>
                {formatBookingDay(day.times[0], timezone)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="time" className="field-label">
            Time
          </label>
          <select id="time" className="field mt-2" value={selectedTime} onChange={(event) => setStartsAt(event.target.value)}>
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

      {selectedTime ? (
        // A new key starts the list again, so tables for an earlier choice never stay on screen.
        <FreeTables
          key={`${selectedTime} ${partySize} ${failedChoices}`}
          startsAt={selectedTime}
          partySize={partySize}
          current={current}
          tableChanges={tableChanges}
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
  current?: CurrentBooking;
  tableChanges: number;
  choosingId: string | null;
  onChoose: (table: FreeTable) => void;
}

function FreeTables({ startsAt, partySize, current, tableChanges, choosingId, onChoose }: FreeTablesProps) {
  const [tables, setTables] = useState<(FreeTable & { isTaken: boolean })[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changingId = current?.id;

  useEffect(() => {
    const controller = new AbortController();
    getFreeTables({ startsAt, partySize, changingId }, controller.signal)
      .then((free) => {
        setTables((shown) => updateTables(shown ?? [], free));
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        // If only an update failed because the connection dropped, keep the list.
        const isRefused = caught instanceof ApiError && caught.status < 500;
        setTables((shown) => (isRefused ? null : shown));
        setError(describeError(caught));
      });
    return () => controller.abort();
  }, [startsAt, partySize, changingId, tableChanges]);

  if (!tables) return <Message text={error ?? "Looking for free tables…"} />;
  if (tables.every((table) => table.isTaken)) return <Message text="No tables are free then. Please try another time." />;

  const isUnchanged = current?.startsAt === startsAt && current.partySize === partySize;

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
          {isUnchanged && table.id === current.table?.id ? (
            <Badge>Your booking</Badge>
          ) : table.isTaken ? (
            <Badge>Just taken</Badge>
          ) : (
            <Button
              size="sm"
              aria-label={`Choose table ${table.label}`}
              loading={choosingId === table.id}
              disabled={choosingId !== null}
              onClick={() => onChoose(table)}
            >
              Choose
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
