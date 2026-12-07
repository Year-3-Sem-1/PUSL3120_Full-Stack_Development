import { createContext } from "react";
import type { PublicUser } from "../types/auth.ts";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthContextValue {
  status: AuthStatus;
  user: PublicUser | null;
  accessToken: string | null;
  login: (email: string, password: string) => Promise<PublicUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<boolean>;
  syncCurrentUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
