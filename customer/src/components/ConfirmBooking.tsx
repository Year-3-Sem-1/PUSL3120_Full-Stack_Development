import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ApiError } from "../api/client.ts";
import { confirmReservation, resendReservationCode } from "../api/reservations.ts";
import { cn } from "../utils/cn.ts";
import { describeError } from "../utils/format.ts";
import { otpField } from "../utils/validation.ts";
import { Button } from "./ui/index.ts";

const codeSchema = z.object({ code: otpField });
const resendWaitSeconds = 60;

interface ConfirmBookingProps {
  reservationId: string;
  email: string;
  onConfirmed: () => void;
  /** The hold is over, so the customer has to choose again. */
  onExpired: () => void;
  onBack: () => void;
}

export function ConfirmBooking({ reservationId, email, onConfirmed, onExpired, onBack }: ConfirmBookingProps) {
  const [error, setError] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendWait, setResendWait] = useState(resendWaitSeconds);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(codeSchema), defaultValues: { code: "" } });

  useEffect(() => {
    if (resendWait === 0) return;
    const timer = window.setTimeout(() => setResendWait(resendWait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendWait]);

  const handleError = (caught: unknown) => {
    if (caught instanceof ApiError && caught.code === "HOLD_EXPIRED") return onExpired();
    setError(describeError(caught));
  };

  const confirm = async ({ code }: { code: string }) => {
    setError(null);
    try {
      await confirmReservation(reservationId, code);
      onConfirmed();
    } catch (caught) {
      handleError(caught);
    }
  };

  const resend = async () => {
    setError(null);
    setIsResending(true);
    try {
      await resendReservationCode(reservationId);
      reset();
      setResendWait(resendWaitSeconds);
      toast.success("A new code is on its way. The old one no longer works.");
    } catch (caught) {
      handleError(caught);
    } finally {
      setIsResending(false);
    }
  };

  const problem = errors.code?.message ?? error;

  return (
    <form onSubmit={handleSubmit(confirm)} className="mt-6" noValidate>
      <label htmlFor="code" className="field-label">
        6-digit code
      </label>
      <input
        id="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="000000"
        className={cn("field mt-2 text-center text-2xl font-extrabold tracking-[0.45em]", problem && "field-invalid")}
        aria-invalid={Boolean(problem)}
        aria-describedby="code-help"
        {...register("code")}
      />
      <p id="code-help" role={problem ? "alert" : undefined} className={problem ? "field-error" : "field-hint"}>
        {problem ?? `We sent it to ${email}. Check your spam folder if you cannot find it.`}
      </p>

      <Button type="submit" size="lg" className="mt-5 w-full" loading={isSubmitting}>
        Confirm booking
      </Button>
      <div className="mt-3 flex flex-wrap justify-between gap-3">
        <Button variant="ghost" size="sm" disabled={isSubmitting} onClick={onBack}>
          Choose another table
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={isResending}
          disabled={isSubmitting || resendWait > 0}
          onClick={() => void resend()}
        >
          {resendWait > 0 ? `Send a new code in ${resendWait}s` : "Send a new code"}
        </Button>
      </div>
    </form>
  );
}
