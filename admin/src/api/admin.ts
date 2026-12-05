import type {
  AccountStatusFilter,
  CreateStaffInput,
  CustomerAccount,
  ListCustomersResponse,
  ListStaffResponse,
  SessionInfo,
  StaffAccount,
  UpdateCustomerInput,
  UpdateStaffInput,
} from "../types/admin.ts";
import type { StaffRole } from "../types/auth.ts";
import { apiRequest } from "./client.ts";

function toQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}

// IDs normally come from the API as hex ObjectIds, but encode them anyway so
// an unexpected value cannot alter the request path.
function resourcePath(base: string, id: string, suffix = ""): string {
  return `${base}/${encodeURIComponent(id)}${suffix}`;
}

export interface ListStaffParams {
  role?: StaffRole;
  status?: AccountStatusFilter;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListCustomersParams {
  status?: AccountStatusFilter;
  search?: string;
  page?: number;
  limit?: number;
}

export function listStaff(params: ListStaffParams = {}) {
  return apiRequest<ListStaffResponse>(
    `/api/admin/staff${toQueryString({
      role: params.role,
      status: params.status ?? "all",
      search: params.search,
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    })}`,
  );
}

export async function getStaffById(id: string): Promise<StaffAccount> {
  const data = await apiRequest<{ user: StaffAccount }>(resourcePath("/api/admin/staff", id));
  return data.user;
}

export async function createStaff(input: CreateStaffInput): Promise<StaffAccount> {
  const data = await apiRequest<{ user: StaffAccount }>("/api/admin/staff", {
    method: "POST",
    body: input,
  });
  return data.user;
}

export async function updateStaff(id: string, input: UpdateStaffInput): Promise<StaffAccount> {
  const data = await apiRequest<{ user: StaffAccount }>(resourcePath("/api/admin/staff", id), {
    method: "PATCH",
    body: input,
  });
  return data.user;
}

export async function disableStaff(id: string): Promise<StaffAccount> {
  const data = await apiRequest<{ user: StaffAccount }>(resourcePath("/api/admin/staff", id, "/disable"), {
    method: "PATCH",
  });
  return data.user;
}

export async function enableStaff(id: string): Promise<StaffAccount> {
  const data = await apiRequest<{ user: StaffAccount }>(resourcePath("/api/admin/staff", id, "/enable"), {
    method: "PATCH",
  });
  return data.user;
}

export async function listStaffSessions(id: string): Promise<SessionInfo[]> {
  const data = await apiRequest<{ sessions: SessionInfo[] }>(resourcePath("/api/admin/staff", id, "/sessions"));
  return data.sessions;
}

export function revokeStaffSessions(id: string) {
  return apiRequest<{ revokedCount: number }>(resourcePath("/api/admin/staff", id, "/revoke-sessions"), {
    method: "POST",
  });
}

export function listCustomers(params: ListCustomersParams = {}) {
  return apiRequest<ListCustomersResponse>(
    `/api/admin/customers${toQueryString({
      status: params.status ?? "all",
      search: params.search,
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    })}`,
  );
}

export async function getCustomerById(id: string): Promise<CustomerAccount> {
  const data = await apiRequest<{ customer: CustomerAccount }>(resourcePath("/api/admin/customers", id));
  return data.customer;
}

export async function updateCustomer(id: string, input: UpdateCustomerInput): Promise<CustomerAccount> {
  const data = await apiRequest<{ customer: CustomerAccount }>(resourcePath("/api/admin/customers", id), {
    method: "PATCH",
    body: input,
  });
  return data.customer;
}

export async function disableCustomer(id: string): Promise<CustomerAccount> {
  const data = await apiRequest<{ customer: CustomerAccount }>(resourcePath("/api/admin/customers", id, "/disable"), {
    method: "PATCH",
  });
  return data.customer;
}

export async function enableCustomer(id: string): Promise<CustomerAccount> {
  const data = await apiRequest<{ customer: CustomerAccount }>(resourcePath("/api/admin/customers", id, "/enable"), {
    method: "PATCH",
  });
  return data.customer;
}

export async function listCustomerSessions(id: string): Promise<SessionInfo[]> {
  const data = await apiRequest<{ sessions: SessionInfo[] }>(resourcePath("/api/admin/customers", id, "/sessions"));
  return data.sessions;
}

export function revokeCustomerSessions(id: string) {
  return apiRequest<{ revokedCount: number }>(resourcePath("/api/admin/customers", id, "/revoke-sessions"), {
    method: "POST",
  });
}
