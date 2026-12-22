export type AccountType = "customer";
export type Role = "customer";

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

/** Response of `POST /api/auth/register` (201). */
export interface RegisterResult {
  user: PublicUser;
  requiresVerification: boolean;
}

export interface RegisterInput {
  name: string;
  email: string;
  phone?: string;
  password: string;
}

export interface VerifyOtpInput {
  email: string;
  otp: string;
}
