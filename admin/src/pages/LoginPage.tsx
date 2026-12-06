import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type KeyboardEvent } from "react";
import { useForm } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { ApiError } from "../api/client.ts";
import logoUrl from "../assets/logo.webp";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError } from "../utils/format.ts";
import { utf8ByteLength } from "../utils/validation.ts";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter the email address linked to your admin account.")
    .max(254, "Email must be 254 characters or fewer.")
    .email("Enter a valid email address, for example admin@restora.test."),
  password: z
    .string()
    .min(1, "Enter your password to continue.")
    .refine((value) => utf8ByteLength(value) <= 72, "Password must be 72 UTF-8 bytes or fewer."),
});

type LoginFormValues = z.infer<typeof loginSchema>;

// Only follow in-app paths. A redirect target must never be able to send the
// browser to another origin or to a protocol-relative address.
function safeRedirectTarget(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}

export function LoginPage() {
  const { status, user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
    mode: "onTouched",
  });

  const passwordRegistration = register("password");

  if (status === "authenticated" && user?.role === "admin") {
    const redirectTo =
      typeof location.state === "object" && location.state !== null && "from" in location.state
        ? safeRedirectTarget(location.state.from)
        : "/dashboard";
    return <Navigate to={redirectTo} replace />;
  }

  const handleCapsCheck = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState("CapsLock"));
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const signedIn = await login(values.email, values.password);
      toast.success(`Welcome back, ${signedIn.name.split(" ")[0]}.`, {
        description: "Your administrator session is now active.",
      });
      navigate("/dashboard", { replace: true });
    } catch (error) {
      let message = "We could not reach the Restora server. Check that the API is running and try again.";
      if (error instanceof ApiError) {
        message = describeApiError(error.code, "We could not sign you in. Please try again.");
        if (error.code === "INVALID_CREDENTIALS") {
          message = "The email or password does not match an active administrator account.";
        } else if (error.code === "FORBIDDEN") {
          message = "This account is not authorised to use the admin console.";
        }
      }
      setServerError(message);
    }
  };

  return (
    <div className="bg-app min-h-screen px-4 py-5 sm:px-6 sm:py-8 lg:px-10">
      <div className="surface-card mx-auto grid min-h-[calc(100vh-2.5rem)] w-full max-w-6xl overflow-hidden lg:min-h-[calc(100vh-4rem)] lg:grid-cols-[1.02fr_1fr]">
        <aside className="login-panel hidden flex-col justify-between p-10 lg:flex xl:p-14">
          <div>
            <div className="bg-surface inline-flex rounded-2xl px-4 py-3">
              <img src={logoUrl} alt="Restora" className="h-24 w-auto max-w-[20rem] object-contain" />
            </div>

            <p className="text-inverse-60 mt-10 text-[0.68rem] font-extrabold uppercase tracking-[0.3em]">
              Admin operations
            </p>
            <h1 className="text-inverse mt-4 max-w-md text-4xl font-extrabold leading-[1.08] tracking-tight xl:text-5xl">
              Calm control for a busy restaurant.
            </h1>
            <p className="text-inverse-70 mt-5 max-w-md text-sm leading-7">
              Sign in to manage staff access, customer accounts, and active sessions from one secure workspace.
            </p>
          </div>
        </aside>

        <section className="bg-surface flex flex-col justify-center px-5 py-8 sm:px-10 sm:py-12 lg:px-12 xl:px-16">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-8 flex items-center justify-between gap-4 lg:hidden">
              <img src={logoUrl} alt="Restora" className="h-7 w-auto max-w-[8.5rem] object-contain" />
              <span className="badge badge-neutral">Admin console</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="badge badge-accent">Admin access only</span>
              <span className="text-secondary text-xs font-semibold">Secure staff sign-in</span>
            </div>

            <h2 className="text-heading mt-4 text-3xl font-extrabold tracking-tight">Welcome back</h2>
            <p className="text-secondary mt-2 text-sm leading-6">
              Enter your administrator credentials to continue to the Restora operations dashboard.
            </p>

            {serverError ? (
              <div role="alert" className="alert alert-error mt-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold">Sign-in unsuccessful</p>
                    <p className="mt-1 text-xs leading-5">{serverError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setServerError(null)}
                    className="btn btn-ghost btn-sm shrink-0"
                  >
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
                  spellCheck={false}
                  placeholder="admin@restora.test"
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
                    Use the email address assigned to your administrator account.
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
                    className="text-secondary hover:text-heading text-xs font-bold transition"
                    aria-pressed={showPassword}
                  >
                    {showPassword ? "Hide password" : "Show password"}
                  </button>
                </div>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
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
                className="btn btn-primary btn-lg w-full">
                {isSubmitting ? "Signing in..." : "Sign in to dashboard"}
              </button>
            </form>

          

            <p className="text-secondary mt-6 text-center text-xs leading-5">
              Need access? Ask an existing administrator to create or re-enable your staff account.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
