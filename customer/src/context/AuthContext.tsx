import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { loginCustomer, logoutSession, refreshSession } from "../api/auth.ts";
import { ApiError, registerSessionInvalidatedHandler, setAccessToken } from "../api/client.ts";
import type { PublicUser } from "../types/auth.ts";
import { AuthContext, type AuthStatus } from "./auth-context.ts";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [accessToken, setTokenState] = useState<string | null>(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setTokenState(null);
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  useEffect(() => {
    registerSessionInvalidatedHandler(clearSession);
    return () => registerSessionInvalidatedHandler(null);
  }, [clearSession]);

  // Restore a session from the HttpOnly refresh cookie on first load. The
  // access token never touches localStorage or sessionStorage.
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
      const session = await loginCustomer(email, password);
      if (session.user.role !== "customer") {
        try {
          await logoutSession();
        } catch {
          // Even if the API cannot revoke the refresh cookie, the local session
          // must still be discarded.
        }
        clearSession();
        throw new ApiError(403, "FORBIDDEN");
      }
      setUser(session.user);
      setTokenState(session.accessToken);
      setStatus("authenticated");
      return session.user;
    },
    [clearSession],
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

  const value = useMemo(
    () => ({ status, user, accessToken, login, logout, refresh }),
    [status, user, accessToken, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
