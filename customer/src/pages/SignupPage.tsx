import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { registerCustomer } from "../api/auth.ts";
import { ApiError } from "../api/client.ts";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError } from "../utils/format.ts";
import { emailField, nameField, passwordField, passwordStrength, phoneField } from "../utils/validation.ts";

const signupSchema = z
  .object({
    name: nameField,
    email: emailField,
    phone: phoneField,
    password: passwordField,
    confirmPassword: z.string().min(1, "Re-enter your password."),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

type SignupFormValues = z.infer<typeof signupSchema>;

export function SignupPage() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverFields, setServerFields] = useState<string[]>([]);
  const [showPasswords, setShowPasswords] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: "", email: "", phone: "", password: "", confirmPassword: "" },
    mode: "onTouched",
  });

  const password = useWatch({ control, name: "password" });
  const strength = passwordStrength(password);
  const rejected = (field: string) => serverFields.includes(field);

  if (status === "authenticated" && user) {
    return <Navigate to="/" replace />;
  }

  const onSubmit = async (values: SignupFormValues) => {
    setServerError(null);
    setServerFields([]);
    try {
      await registerCustomer({
        name: values.name.trim(),
        email: values.email.trim(),
        phone: values.phone.trim() || undefined,
        password: values.password,
      });
      toast.success("Account created.", {
        description: "Sign in with your new customer account to continue.",
      });
      navigate("/login", {
        replace: true,
        state: { registeredEmail: values.email.trim(), justRegistered: true },
      });
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setServerError("We could not reach the Restora server. Check your connection and try again.");
        return;
      }

      if (error.code === "EMAIL_IN_USE") {
        setError("email", {
          type: "server",
          message: "An account with this email address already exists. Try logging in instead.",
        });
        setServerError(describeApiError(error.code));
        return;
      }

      if (error.code === "INVALID_INPUT" && error.fields && error.fields.length > 0) {
        setServerFields(error.fields);
        setServerError("Please check the highlighted fields and try again.");
        return;
      }

      setServerError(describeApiError(error.code, "We could not create your account. Please try again."));
    }
  };

  return (
    <AuthLayout
      wide
      eyebrow="Create your account"
      asideTitle="One account for every visit."
      asideCopy="Save your details once, then order and book faster whenever you visit Restora."
      points={[
        "Passwords need at least 12 characters, upper and lower case letters, and a number.",
        "Your phone number is optional, but it helps the team reach you about a table.",
        "Your refresh token stays in an HttpOnly cookie and never touches JavaScript storage.",
      ]}
      footer={
        <p className="text-secondary text-center text-xs leading-5">
          Already have an account?{" "}
          <Link to="/login" className="link">
            Log in
          </Link>
        </p>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge badge-accent">New customer</span>
        <span className="text-secondary text-xs font-semibold">Takes about a minute</span>
      </div>

      <h2 className="text-heading mt-4 text-3xl font-extrabold tracking-tight">Create your account</h2>
      <p className="text-secondary mt-2 text-sm leading-6">
        Use a valid email address. You will sign in with it after your account is created.
      </p>

      {serverError ? (
        <div role="alert" className="alert alert-error mt-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-extrabold">Could not create the account</p>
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
          <label htmlFor="name" className="field-label">
            Full name
          </label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            placeholder="Nimal Perera"
            className={cn("field mt-2", (errors.name || rejected("name")) && "field-invalid")}
            aria-invalid={Boolean(errors.name) || rejected("name")}
            aria-describedby={errors.name ? "name-error" : "name-hint"}
            {...register("name")}
          />
          {errors.name ? (
            <p id="name-error" className="field-error">
              {errors.name.message}
            </p>
          ) : (
            <p id="name-hint" className="field-hint">
              Use the name you would like the restaurant to see.
            </p>
          )}
        </div>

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
            className={cn("field mt-2", (errors.email || rejected("email")) && "field-invalid")}
            aria-invalid={Boolean(errors.email) || rejected("email")}
            aria-describedby={errors.email ? "email-error" : "email-hint"}
            {...register("email")}
          />
          {errors.email ? (
            <p id="email-error" className="field-error">
              {errors.email.message}
            </p>
          ) : (
            <p id="email-hint" className="field-hint">
              This email becomes your sign-in name.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="phone" className="field-label">
            Phone number <span className="text-secondary font-semibold">(optional)</span>
          </label>
          <input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            enterKeyHint="next"
            placeholder="+94 77 123 4567"
            className={cn("field mt-2", (errors.phone || rejected("phone")) && "field-invalid")}
            aria-invalid={Boolean(errors.phone) || rejected("phone")}
            aria-describedby={errors.phone ? "phone-error" : "phone-hint"}
            {...register("phone")}
          />
          {errors.phone ? (
            <p id="phone-error" className="field-error">
              {errors.phone.message}
            </p>
          ) : (
            <p id="phone-hint" className="field-hint">
              Include a country code if you are outside Sri Lanka.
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
              onClick={() => setShowPasswords((visible) => !visible)}
              className="text-secondary text-xs font-bold"
              aria-pressed={showPasswords}
            >
              {showPasswords ? "Hide passwords" : "Show passwords"}
            </button>
          </div>
          <input
            id="password"
            type={showPasswords ? "text" : "password"}
            autoComplete="new-password"
            enterKeyHint="next"
            placeholder="At least 12 characters"
            className={cn("field mt-2", (errors.password || rejected("password")) && "field-invalid")}
            aria-invalid={Boolean(errors.password) || rejected("password")}
            aria-describedby={errors.password ? "password-error" : "password-hint"}
            {...register("password")}
          />

          {password.length > 0 ? (
            <div className="mt-2">
              <div className="strength-track" aria-hidden="true">
                {[0, 1, 2, 3].map((index) => (
                  <span
                    key={index}
                    className={cn("strength-segment", index < strength.score && "strength-on")}
                  />
                ))}
              </div>
              <p className="field-hint">
                Strength: <span className="text-heading font-bold">{strength.label}</span>
                {strength.guidance.length > 0 ? ` — ${strength.guidance.join(". ")}.` : null}
              </p>
            </div>
          ) : null}

          {errors.password ? (
            <p id="password-error" className="field-error">
              {errors.password.message}
            </p>
          ) : (
            <p id="password-hint" className="field-hint">
              12-72 characters, with upper case, lower case, and a number.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="confirmPassword" className="field-label">
            Confirm password
          </label>
          <input
            id="confirmPassword"
            type={showPasswords ? "text" : "password"}
            autoComplete="new-password"
            enterKeyHint="done"
            placeholder="Re-enter your password"
            className={cn(
              "field mt-2",
              (errors.confirmPassword || rejected("confirmPassword")) && "field-invalid",
            )}
            aria-invalid={Boolean(errors.confirmPassword) || rejected("confirmPassword")}
            aria-describedby={errors.confirmPassword ? "confirm-password-error" : "confirm-password-hint"}
            {...register("confirmPassword")}
          />
          {errors.confirmPassword ? (
            <p id="confirm-password-error" className="field-error">
              {errors.confirmPassword.message}
            </p>
          ) : (
            <p id="confirm-password-hint" className="field-hint">
              Enter the same password again.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting || status === "loading"}
          className="btn btn-primary btn-lg btn-block"
        >
          {isSubmitting ? "Creating account..." : "Create account"}
        </button>
      </form>

      <p className="text-secondary mt-5 text-center text-xs leading-5">
        By creating an account you agree to use Restora responsibly. We store only the details you provide.
      </p>
    </AuthLayout>
  );
}
