export type StaffRole = "kitchen" | "admin";
export type Role = StaffRole | "customer";
export type AccountType = "customer" | "staff";

export interface PublicUser {
  id: string;
  accountType: AccountType;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
}

export interface AuthSessionResponse {
  user: PublicUser;
  accessToken: string;
}

export interface DecodedAccessClaims {
  sub?: string;
  act?: string;
  sid?: string;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}
