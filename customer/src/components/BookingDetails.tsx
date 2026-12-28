import type { FreeTable } from "../api/reservations.ts";
import { formatBookingDay, formatBookingTime } from "../utils/booking.ts";

interface BookingDetailsProps {
  startsAt: string;
  endsAt?: string;
  timezone: string;
  table: FreeTable | null;
  partySize: number;
}

export function BookingDetails({ startsAt, endsAt, timezone, table, partySize }: BookingDetailsProps) {
  const guests = partySize === 1 ? "1 guest" : `${partySize} guests`;
  return (
    <div>
      <p className="text-heading font-bold">
        {formatBookingDay(startsAt, timezone)}, {formatBookingTime(startsAt, timezone)}
        {endsAt ? ` to ${formatBookingTime(endsAt, timezone)}` : null}
      </p>
      <p className="text-secondary text-sm">{table ? `Table ${table.label} · ${table.hall} · ${guests}` : guests}</p>
    </div>
  );
}
