import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { checkIn, type TableSession } from "../api/qr.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import { describeError } from "../utils/format.ts";
import { emailField, loginPasswordField } from "../utils/validation.ts";
import { Button, Modal } from "./ui/index.ts";

const checkInSchema = z.object({ email: emailField, password: loginPasswordField });

interface CheckInProps {
  qrToken: string;
  tableLabel: string;
  onCheckedIn: (session: TableSession) => void;
  onClose: () => void;
}

/** Asks for the login every time, because the phone may be logged in to someone else's account. */
export function CheckIn({ qrToken, tableLabel, onCheckedIn, onClose }: CheckInProps) {
  const { user, login } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(checkInSchema), defaultValues: { email: user?.email ?? "", password: "" } });

  const submit = async ({ email, password }: z.infer<typeof checkInSchema>) => {
    setError(null);
    try {
      await login(email, password);
      onCheckedIn(await checkIn(qrToken, password));
    } catch (caught) {
      setError(describeError(caught));
    }
  };

  return (
    <Modal open title={`Check in at table ${tableLabel}`} size="sm" onClose={onClose}>
      <form onSubmit={handleSubmit(submit)} noValidate>
        <p className="text-secondary text-sm leading-6">Log in with the account you used to book this table.</p>

        <label htmlFor="check-in-email" className="field-label mt-5 block">
          Email address
        </label>
        <input
          id="check-in-email"
          type="email"
          autoComplete="username"
          className={cn("field mt-2", errors.email && "field-invalid")}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "check-in-email-error" : undefined}
          {...register("email")}
        />
        {errors.email ? (
          <p id="check-in-email-error" role="alert" className="field-error">
            {errors.email.message}
          </p>
        ) : null}

        <label htmlFor="check-in-password" className="field-label mt-4 block">
          Password
        </label>
        <input
          id="check-in-password"
          type="password"
          autoComplete="current-password"
          className={cn("field mt-2", errors.password && "field-invalid")}
          aria-invalid={Boolean(errors.password)}
          aria-describedby={errors.password ? "check-in-password-error" : undefined}
          {...register("password")}
        />
        {errors.password ? (
          <p id="check-in-password-error" role="alert" className="field-error">
            {errors.password.message}
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="alert alert-error mt-5 text-sm">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="mt-5 w-full" loading={isSubmitting}>
          Check in
        </Button>
      </form>
    </Modal>
  );
}
