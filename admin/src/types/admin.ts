import type { StaffRole } from "./auth.ts";

export type AccountStatusFilter = "active" | "disabled" | "all";

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface StaffAccount {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  disabledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAccount {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  noShowCount: number;
  disabledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionInfo {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface ListStaffResponse {
  users: StaffAccount[];
  pagination: Pagination;
}

export interface ListCustomersResponse {
  customers: CustomerAccount[];
  pagination: Pagination;
}

export interface CreateStaffInput {
  name: string;
  email: string;
  phone?: string | null;
  role: StaffRole;
  password: string;
}

export interface UpdateStaffInput {
  name?: string;
  email?: string;
  phone?: string | null;
  role?: StaffRole;
  password?: string;
}

export interface UpdateCustomerInput {
  name?: string;
  email?: string;
  phone?: string | null;
  noShowCount?: number;
  password?: string;
}
