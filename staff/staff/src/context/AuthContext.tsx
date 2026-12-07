import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchCurrentUser, loginKitchen, logoutSession, refreshSession } from "../api/auth.ts";
import { ApiError, getAccessToken, registerSessionInvalidatedHandler, setAccessToken } from "../api/client.ts";
import type { PublicUser } from "../types/auth.ts";
import { AuthContext, type AuthStatus } from "./auth-context.ts";

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [accessToken, setTokenState] = useState<string | null>(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setTokenState(null);
    setUser(null);
    setStatus("unauthenticated");
    // Prevent one kitchen account's cached data from being shown to the next
    // account that signs in on this browser.
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    registerSessionInvalidatedHandler(clearSession);
    return () => registerSessionInvalidatedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    (async () => {
      const session = await refreshSession();
      if (!active) return;
      if (session) {
        setUser(session.user);
        setTokenState(session.accessToken);
        setStatus("authenticated");
      } else {
        clearSession();
      }
    })();
    return () => {
      active = false;
    };
  }, [clearSession]);

  const login = useCallback(
    async (email: string, password: string): Promise<PublicUser> => {
      const session = await loginKitchen(email, password);
      if (session.user.role !== "kitchen") {
        try {
          await logoutSession();
        } catch {
          // Even if the API cannot revoke the refresh cookie, the local session
          // must still be discarded.
        }
        clearSession();
        throw new ApiError(403, "FORBIDDEN");
      }
      queryClient.clear();
      setUser(session.user);
      setTokenState(session.accessToken);
      setStatus("authenticated");
      return session.user;
    },
    [clearSession, queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const refresh = useCallback(async (): Promise<boolean> => {
    const session = await refreshSession();
    if (session) {
      setUser(session.user);
      setTokenState(session.accessToken);
      setStatus("authenticated");
      return true;
    }
    clearSession();
    return false;
  }, [clearSession]);

  const syncCurrentUser = useCallback(async () => {
    const current = await fetchCurrentUser();
    if (current.role !== "kitchen") {
      try {
        await logoutSession();
      } catch {
        // Ignore revocation failures; the local session is cleared regardless.
      }
      clearSession();
      return;
    }
    setUser(current);
    setTokenState(getAccessToken());
  }, [clearSession]);

  const value = useMemo(
    () => ({ status, user, accessToken, login, logout, refresh, syncCurrentUser }),
    [status, user, accessToken, login, logout, refresh, syncCurrentUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
