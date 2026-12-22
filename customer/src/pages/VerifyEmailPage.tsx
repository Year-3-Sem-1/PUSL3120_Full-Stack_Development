import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { resendCustomerOtp, verifyCustomerOtp } from "../api/auth.ts";
import { ApiError } from "../api/client.ts";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError } from "../utils/format.ts";
import { otpField } from "../utils/validation.ts";

const verifySchema = z.object({
  otp: otpField,
});

type VerifyFormValues = z.infer<typeof verifySchema>;

interface VerifyLocationState {
  email?: string;
}

const resendCooldownSeconds = 60;

export function VerifyEmailPage() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as VerifyLocationState | null;
  const email = typeof state?.email === "string" ? state.email : "";

  const [serverError, setServerError] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerifyFormValues>({
    resolver: zodResolver(verifySchema),
    defaultValues: { otp: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (status === "authenticated" && user) {
    return <Navigate to="/" replace />;
  }

  if (!email) {
    return <Navigate to="/signup" replace />;
  }

  const onSubmit = async (values: VerifyFormValues) => {
    setServerError(null);
    try {
      await verifyCustomerOtp({ email, otp: values.otp.trim() });
      toast.success("Email verified.", {
        description: "Sign in with your new customer account to continue.",
      });
      navigate("/login", {
        replace: true,
        state: { registeredEmail: email, emailVerified: true },
      });
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setServerError("We could not reach the Restora server. Check your connection and try again.");
        return;
      }
      if (error.code === "EMAIL_ALREADY_VERIFIED") {
        toast.info("This email address is already verified.", {
          description: "Sign in with your customer account to continue.",
        });
        navigate("/login", {
          replace: true,
          state: { registeredEmail: email, emailVerified: true },
        });
        return;
      }
      setServerError(describeApiError(error.code, "We could not verify that code. Please try again."));
    }
  };

  const handleResend = async () => {
    setResendError(null);
    setIsResending(true);
    try {
      await resendCustomerOtp(email);
      setCooldown(resendCooldownSeconds);
      toast.success("A new code is on its way.", {
        description: `Check ${email} for the latest 6-digit code.`,
      });
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setResendError("We could not reach the Restora server. Check your connection and try again.");
        return;
      }
      if (error.code === "OTP_RESEND_TOO_SOON" || error.code === "TOO_MANY_REQUESTS") {
        setCooldown(resendCooldownSeconds);
      }
      setResendError(describeApiError(error.code, "We could not send a new code. Please try again."));
    } finally {
      setIsResending(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Verify your email"
      asideTitle="One quick code, then you're in."
      asideCopy="We sent a 6-digit verification code to your email address. Enter it to activate your Restora account."
      footer={
        <p className="text-secondary text-center text-xs leading-5">
          Wrong email address?{" "}
          <Link to="/signup" className="link">
            Create a new account
          </Link>{" "}
          or{" "}
          <Link to="/login" className="link">
            go to login
          </Link>
        </p>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge badge-accent">Email verification</span>
        <span className="text-secondary text-xs font-semibold">Code expires in 10 minutes</span>
      </div>

      <h2 className="text-heading mt-4 text-3xl font-extrabold tracking-tight">Check your email</h2>
      <p className="text-secondary mt-2 text-sm leading-6">
        Enter the 6-digit code we sent to <span className="text-heading font-bold">{email}</span>.
      </p>

      {serverError ? (
        <div role="alert" className="alert alert-error mt-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-extrabold">Verification unsuccessful</p>
              <p className="mt-1 text-xs leading-5">{serverError}</p>
            </div>
            <button type="button" onClick={() => setServerError(null)} className="btn btn-ghost btn-sm shrink-0">
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="mt-7 space-y-5" noValidate>
        <div>
          <label htmlFor="otp" className="field-label">
            Verification code
          </label>
          <input
            id="otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            enterKeyHint="done"
            placeholder="000000"
            className={cn(
              "field mt-2 text-center text-2xl font-extrabold tracking-[0.45em]",
              errors.otp && "field-invalid",
            )}
            style={{ fontFamily: "var(--font-mono)" }}
            aria-invalid={Boolean(errors.otp)}
            aria-describedby={errors.otp ? "otp-error" : "otp-hint"}
            {...register("otp")}
          />
          {errors.otp ? (
            <p id="otp-error" className="field-error">
              {errors.otp.message}
            </p>
          ) : (
            <p id="otp-hint" className="field-hint">
              Check your spam folder if you cannot find the email.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || status === "loading"}
          className="btn btn-primary btn-lg btn-block"
        >
          {isSubmitting ? "Verifying..." : "Verify email"}
        </button>
      </form>

      <div className="surface-muted mt-6 rounded-2xl p-4">
        <p className="text-secondary text-xs leading-5">
          Did not get the code? Check your spam folder, then request a new one.
        </p>
        {resendError ? (
          <p role="alert" className="field-error mt-2">
            {resendError}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={isResending || cooldown > 0}
          className="btn btn-secondary btn-sm mt-3"
        >
          {isResending ? "Sending..." : cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
        </button>
      </div>
    </AuthLayout>
  );
}
