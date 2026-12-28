import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { type HeldReservation, holdTable } from "../api/reservations.ts";
import { BookingDetails } from "../components/BookingDetails.tsx";
import { BookingPage } from "../components/BookingPage.tsx";
import { type BookingChoice, BookingSearch } from "../components/BookingSearch.tsx";
import { ConfirmBooking } from "../components/ConfirmBooking.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { formatLocalTime } from "../utils/booking.ts";
import { describeApiError } from "../utils/format.ts";

export function ReservePage() {
  return (
    <BookingPage
      path="/reserve"
      title="Reserve a table"
      intro="Tables are yours for 2 hours. Book up to 2 weeks ahead."
    >
      <BookingSteps />
    </BookingPage>
  );
}

function BookingSteps() {
  const { user } = useAuth();
  const [step, setStep] = useState<"search" | "code" | "booked">("search");
  const [booking, setBooking] = useState<(BookingChoice & HeldReservation) | null>(null);

  const chooseTable = async (choice: BookingChoice) => {
    const { table, startsAt, partySize } = choice;
    const held = await holdTable({ tableId: table.id, startsAt, partySize });
    setBooking({ ...choice, ...held });
    setStep("code");
  };

  if (!booking || step === "search") return <BookingSearch initial={booking ?? undefined} onChoose={chooseTable} />;

  return (
    <section className="surface-card mt-6 p-5 sm:p-8">
      <h2 className="text-heading mb-3 text-xl font-extrabold">
        {step === "booked" ? "Your table is booked" : "Confirm your booking"}
      </h2>
      <BookingDetails {...booking} />

      {step === "booked" ? (
        <>
          <p className="alert alert-success mt-6 text-sm">
            When you arrive, scan the QR code on your table and log in with this account.
          </p>
          <Link to="/reservations" className="btn btn-primary btn-lg mt-6 w-full">
            See my reservations
          </Link>
        </>
      ) : (
        <>
          <p className="alert alert-info mt-6 text-sm">
            We are holding this table for you until {formatLocalTime(booking.heldUntil)}.
          </p>
          <ConfirmBooking
            reservationId={booking.id}
            email={user?.email ?? "your email"}
            onConfirmed={() => setStep("booked")}
            onBack={() => setStep("search")}
            onExpired={() => {
              toast.error(describeApiError("HOLD_EXPIRED"));
              setStep("search");
            }}
          />
        </>
      )}
    </section>
  );
}
