import type { AuthSessionResponse, PublicUser } from "../types/auth.ts";
import { apiRequest, refreshAccessSession, setAccessToken } from "./client.ts";

// The API issues the access token in the body and the refresh token as an
// HttpOnly cookie. Only the kitchen role is accepted by this endpoint, so an
// administrator or customer credential cannot open the kitchen workspace.
export async function loginKitchen(email: string, password: string): Promise<AuthSessionResponse> {
  const session = await apiRequest<AuthSessionResponse>("/api/auth/kitchen/login", {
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
