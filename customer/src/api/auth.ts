import type {
  AuthSessionResponse,
  PublicUser,
  RegisterInput,
  RegisterResult,
  VerifyOtpInput,
} from "../types/auth.ts";
import { ApiError, apiRequest, refreshAccessSession, setAccessToken } from "./client.ts";

// The API issues the access token in the body and the refresh token as an
// HttpOnly cookie. Only the customer role is accepted by this endpoint, so a
// staff credential cannot open a customer session.
export async function loginCustomer(email: string, password: string): Promise<AuthSessionResponse> {
  const session = await apiRequest<AuthSessionResponse>("/api/auth/customer/login", {
    method: "POST",
    body: { email, password },
    auth: false,
  });
  if (session.user.role !== "customer") {
    throw new ApiError(403, "FORBIDDEN");
  }
  setAccessToken(session.accessToken);
  return session;
}

/** `POST /api/auth/register` → 201 RegisterResult. */
export async function registerCustomer(input: RegisterInput): Promise<RegisterResult> {
  const body: RegisterInput = {
    name: input.name,
    email: input.email,
    password: input.password,
  };
  // The API treats an empty phone as invalid, so omit it when left blank.
  if (input.phone) {
    body.phone = input.phone;
  }
  return apiRequest<RegisterResult>("/api/auth/register", {
    method: "POST",
    body,
    auth: false,
    retryOnUnauthorized: false,
  });
}

/** `POST /api/auth/customer/verify-otp` → 200 verified customer. */
export async function verifyCustomerOtp(input: VerifyOtpInput): Promise<PublicUser> {
  const data = await apiRequest<{ user: PublicUser }>("/api/auth/customer/verify-otp", {
    method: "POST",
    body: input,
    auth: false,
    retryOnUnauthorized: false,
  });
  return data.user;
}

/** `POST /api/auth/customer/resend-otp` → 202 accepted. */
export async function resendCustomerOtp(email: string): Promise<void> {
  await apiRequest<{ status: string }>("/api/auth/customer/resend-otp", {
    method: "POST",
    body: { email },
    auth: false,
    retryOnUnauthorized: false,
  });
}

export async function refreshSession(): Promise<AuthSessionResponse | null> {
  return refreshAccessSession();
}

export async function logoutSession(): Promise<void> {
  try {
    await apiRequest<void>("/api/auth/logout", {
      method: "POST",
      auth: false,
    });
  } finally {
    setAccessToken(null);
  }
}

export async function fetchCurrentUser(): Promise<PublicUser> {
  const data = await apiRequest<{ user: PublicUser }>("/api/auth/me");
  return data.user;
}
