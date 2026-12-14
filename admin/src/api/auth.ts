import type { AuthSessionResponse, PublicUser } from "../types/auth.ts";
import { apiRequest, refreshAccessSession, setAccessToken } from "./client.ts";

// The administrator console must sign in through the admin-only endpoint. The
// access token is returned in the body and the refresh token stays in an
// HttpOnly cookie scoped to this app's cookie name. Do not touch any auth 
export async function loginAdmin(email: string, password: string): Promise<AuthSessionResponse> {
  const session = await apiRequest<AuthSessionResponse>("/api/auth/admin/login", {
    method: "POST",
    body: { email, password },
    auth: false,
  });
  setAccessToken(session.accessToken);
  return session;
}

export async function refreshSession(): Promise<AuthSessionResponse | null> {
  return refreshAccessSession();
}

export async function logoutStaff(): Promise<void> {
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
