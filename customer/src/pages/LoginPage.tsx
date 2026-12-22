import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type KeyboardEvent } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { ApiError } from "../api/client.ts";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError, firstNameOf } from "../utils/format.ts";
import { emailField, loginPasswordField } from "../utils/validation.ts";

const loginSchema = z.object({
  email: emailField,
  password: loginPasswordField,
});

type LoginFormValues = z.infer<typeof loginSchema>;

interface LoginLocationState {
  registeredEmail?: string;
  emailVerified?: boolean;
  from?: string;
}

export function LoginPage() {
  const { status, user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LoginLocationState | null;
  const registeredEmail = typeof state?.registeredEmail === "string" ? state.registeredEmail : "";
  const emailVerified = state?.emailVerified === true;
  const redirectTo = typeof state?.from === "string" && state.from.startsWith("/") ? state.from : "/";

  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: registeredEmail, password: "" },
    mode: "onTouched",
  });

  const passwordRegistration = register("password");

  if (status === "authenticated" && user) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleCapsCheck = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState("CapsLock"));
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const signedIn = await login(values.email, values.password);
      toast.success(`Welcome back, ${firstNameOf(signedIn.name)}.`, {
        description: "Your customer session is now active.",
      });
      navigate(redirectTo, { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.code === "EMAIL_NOT_VERIFIED") {
        toast.info("Verify your email address to continue.", {
          description: "Enter the 6-digit code we emailed you when you signed up.",
        });
        navigate("/verify-email", { replace: true, state: { email: values.email.trim() } });
        return;
      }

      let message = "We could not reach the Restora server. Check your connection and try again.";
      if (error instanceof ApiError) {
        message = describeApiError(error.code, "We could not sign you in. Please try again.");
        if (error.code === "INVALID_CREDENTIALS") {
          message = "The email or password does not match an active customer account.";
        } else if (error.code === "FORBIDDEN") {
          message = "This account is not a customer account. Staff should use their own Restora workspace.";
        }
      }
      setServerError(message);
    }
  };

  return (
    <AuthLayout
      eyebrow="Customer access"
      asideTitle="Your table, one sign-in away."
      asideCopy="Sign in to keep your orders, bookings, and contact details in one place."
      footer={
        <p className="text-secondary text-center text-xs leading-5">
          New to Restora?{" "}
          <Link to="/signup" className="link">
            Create an account
          </Link>
        </p>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge badge-accent">Customer sign-in</span>
        <span className="text-secondary text-xs font-semibold">
          {status === "loading" ? "Checking session" : "Secure session"}
        </span>
      </div>

      <h2 className="text-heading mt-4 text-3xl font-extrabold tracking-tight">Welcome back</h2>
      <p className="text-secondary mt-2 text-sm leading-6">
        Enter the email and password for your Restora customer account.
      </p>

      {emailVerified ? (
        <div role="status" className="alert alert-success mt-6">
          <p className="text-sm font-extrabold">Email verified</p>
          <p className="mt-1 text-xs leading-5">Sign in with your new customer account to continue.</p>
        </div>
      ) : null}

      {serverError ? (
        <div role="alert" className="alert alert-error mt-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-extrabold">Sign-in unsuccessful</p>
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
          <label htmlFor="email" className="field-label">
            Email address
          </label>
          <input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            placeholder="you@example.com"
            className={cn("field mt-2", errors.email && "field-invalid")}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "email-error" : "email-hint"}
            {...register("email")}
          />
          {errors.email ? (
            <p id="email-error" className="field-error">
              {errors.email.message}
            </p>
          ) : (
            <p id="email-hint" className="field-hint">
              Use the email address you registered with Restora.
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="password" className="field-label">
              Password
            </label>
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="text-secondary text-xs font-bold"
              aria-pressed={showPassword}
            >
              {showPassword ? "Hide password" : "Show password"}
            </button>
          </div>
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            enterKeyHint="go"
            placeholder="Enter your password"
            className={cn("field mt-2", errors.password && "field-invalid")}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password ? "password-error" : capsLock ? "password-caps" : "password-hint"
            }
            {...passwordRegistration}
            onKeyDown={handleCapsCheck}
            onKeyUp={handleCapsCheck}
            onBlur={(event) => {
              setCapsLock(false);
              passwordRegistration.onBlur(event);
            }}
          />
          {errors.password ? (
            <p id="password-error" className="field-error">
              {errors.password.message}
            </p>
          ) : capsLock ? (
            <p id="password-caps" className="field-hint text-heading font-bold">
              Caps Lock is on.
            </p>
          ) : (
            <p id="password-hint" className="field-hint">
              Passwords are case-sensitive.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || status === "loading"}
          className="btn btn-primary btn-lg btn-block"
        >
          {isSubmitting ? "Signing in..." : "Log in"}
        </button>
      </form>

      <div className="divider my-7" />

      <p className="text-secondary text-center text-xs leading-5">
        Forgot your password? Ask a Restora team member to reset it for you.
      </p>
    </AuthLayout>
  );
}
