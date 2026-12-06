import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  disableCustomer,
  enableCustomer,
  listCustomers,
  updateCustomer,
} from "../api/admin.ts";
import { ApiError } from "../api/client.ts";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { Modal } from "../components/Modal.tsx";
import { SessionsModal } from "../components/SessionsModal.tsx";
import { useDebouncedValue } from "../hooks/useDebouncedValue.ts";
import type { AccountStatusFilter, CustomerAccount } from "../types/admin.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError, formatDateOnly, initialsFor } from "../utils/format.ts";
import {
  emailField,
  nameField,
  optionalPasswordField,
  passwordStrength,
  phoneField,
} from "../utils/validation.ts";

const editCustomerSchema = z
  .object({
    name: nameField,
    email: emailField,
    phone: phoneField,
    noShowCount: z.coerce
      .number()
      .int("Use a whole number.")
      .min(0, "No-show count cannot be negative.")
      .max(999, "Use 999 or fewer."),
    password: optionalPasswordField,
    confirmPassword: z.string(),
  })
  .refine((data) => !data.password || data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type EditCustomerForm = z.input<typeof editCustomerSchema>;
type EditCustomerOutput = z.output<typeof editCustomerSchema>;

const defaultEditValues: EditCustomerForm = {
  name: "",
  email: "",
  phone: "",
  noShowCount: 0,
  password: "",
  confirmPassword: "",
};

function CustomerTableSkeleton() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, index) => (
        <tr key={index} className="table-row">
          <td className="px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="skeleton h-9 w-9 rounded-full" />
              <div className="space-y-1.5">
                <div className="skeleton h-3 w-28" />
                <div className="skeleton h-2.5 w-40" />
              </div>
            </div>
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-3 w-24" />
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-5 w-12 rounded-full" />
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-5 w-20 rounded-full" />
          </td>
          <td className="px-4 py-4">
            <div className="skeleton h-3 w-20" />
          </td>
          <td className="px-5 py-4">
            <div className="flex justify-end gap-2">
              <div className="skeleton h-7 w-14" />
              <div className="skeleton h-7 w-20" />
              <div className="skeleton h-7 w-16" />
            </div>
          </td>
        </tr>
      ))}
    </>
  );
}

export function CustomersPage() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>("all");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);

  const [editingCustomer, setEditingCustomer] = useState<CustomerAccount | null>(null);
  const [sessionTarget, setSessionTarget] = useState<CustomerAccount | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{ customer: CustomerAccount; action: "disable" | "enable" } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const customersQuery = useQuery({
    queryKey: ["admin", "customers", { search: debouncedSearch, statusFilter, page }],
    queryFn: () =>
      listCustomers({
        search: debouncedSearch.trim() || undefined,
        status: statusFilter,
        page,
        limit: 10,
      }),
    placeholderData: keepPreviousData,
  });

  const invalidateCustomers = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "customers"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };

  const editForm = useForm<EditCustomerForm, unknown, EditCustomerOutput>({
    resolver: zodResolver(editCustomerSchema),
    defaultValues: defaultEditValues,
    mode: "onTouched",
  });

  const editPassword = editForm.watch("password");
  const editStrength = passwordStrength(editPassword ?? "");

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: EditCustomerOutput }) =>
      updateCustomer(id, {
        name: values.name,
        email: values.email,
        phone: values.phone ? values.phone : null,
        noShowCount: values.noShowCount,
        ...(values.password ? { password: values.password } : {}),
      }),
    onSuccess: (updated) => {
      toast.success(`Updated customer ${updated.name}.`, {
        description: "Profile changes are saved. Password resets revoke active sessions.",
      });
      setEditingCustomer(null);
      setEditError(null);
      invalidateCustomers();
    },
    onError: (error) => {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not update the customer. try again.";
      setEditError(message);
      toast.error("Update failed", { description: message });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, disable }: { id: string; disable: boolean }) =>
      disable ? disableCustomer(id) : enableCustomer(id),
    onSuccess: (updated) => {
      toast.success(
        updated.disabledAt
          ? `${updated.name} has been disabled and signed out.`
          : `${updated.name} has been re-enabled.`,
        { description: updated.disabledAt ? "All active sessions were revoked." : "The customer can sign in again." },
      );
      setConfirmTarget(null);
      invalidateCustomers();
    },
    onError: (error) => {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not update the account status. Try again.";
      toast.error("Status change failed", { description: message });
    },
  });

  const openEdit = (customer: CustomerAccount) => {
    setEditingCustomer(customer);
    setEditError(null);
    setShowPassword(false);
    editForm.reset({
      name: customer.name,
      email: customer.email,
      phone: customer.phone ?? "",
      noShowCount: customer.noShowCount,
      password: "",
      confirmPassword: "",
    });
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPage(1);
  };

  const customers = customersQuery.data?.customers ?? [];
  const pagination = customersQuery.data?.pagination ?? { page: 1, limit: 10, total: 0, totalPages: 1 };
  const rangeStart = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="space-y-6">
      <section className="surface-card animate-fade-up p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <div>
              <label htmlFor="customer-search" className="field-label">
                Search customers
              </label>
              <input
                id="customer-search"
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search by name or email..."
                className="field mt-2"
              />
            </div>

            <div>
              <label htmlFor="customer-status" className="field-label">
                Status
              </label>
              <select
                id="customer-status"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value as AccountStatusFilter);
                  setPage(1);
                }}
                className="field mt-2"
              >
                <option value="all">All statuses</option>
                <option value="active">Active only</option>
                <option value="disabled">Disabled only</option>
              </select>
            </div>
          </div>

          
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="badge badge-neutral">
            {pagination.total} result{pagination.total === 1 ? "" : "s"}
          </span>
          {search ? (
            <button type="button" onClick={clearFilters} className="btn btn-ghost btn-sm">
              Clear filters
            </button>
          ) : null}
          <span className="text-secondary text-xs">Search updates automatically as you type.</span>
        </div>
      </section>

      <section className="surface-card animate-fade-up overflow-hidden" style={{ animationDelay: "60ms" }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[58rem] text-left text-sm">
            <thead>
              <tr className="table-head">
                <th className="px-5 py-3.5 font-extrabold">Customer</th>
                <th className="px-4 py-3.5 font-extrabold">Phone</th>
                <th className="px-4 py-3.5 font-extrabold">No-shows</th>
                <th className="px-4 py-3.5 font-extrabold">Status</th>
                <th className="px-4 py-3.5 font-extrabold">Joined</th>
                <th className="px-5 py-3.5 text-right font-extrabold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {customersQuery.isLoading ? (
                <CustomerTableSkeleton />
              ) : customersQuery.isError ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8">
                    <div className="alert alert-error" role="alert">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-extrabold">We could not load the customer directory.</p>
                          <p className="mt-1 text-xs leading-5">Check the API connection, then try again.</p>
                        </div>
                        <button type="button" onClick={() => void customersQuery.refetch()} className="btn btn-dark btn-sm shrink-0">
                          Try again
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <p className="text-heading text-sm font-extrabold">No customer accounts match your filters</p>
                    <p className="text-secondary mx-auto mt-1 max-w-sm text-xs leading-5">
                      Try a different search term, or clear the filters to see the full directory.
                    </p>
                    <button type="button" onClick={clearFilters} className="btn btn-secondary btn-sm mt-3">
                      Clear filters
                    </button>
                  </td>
                </tr>
              ) : (
                customers.map((customer) => {
                  const isDisabled = Boolean(customer.disabledAt);
                  return (
                    <tr key={customer.id} className="table-row">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="monogram monogram-lavender h-9 w-9 text-[0.65rem]">
                            {initialsFor(customer.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-heading truncate text-sm font-extrabold">{customer.name}</p>
                            <p className="text-secondary truncate text-xs">{customer.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="text-secondary px-4 py-4 text-xs">{customer.phone ?? "Not provided"}</td>
                      <td className="px-4 py-4">
                        <span
                          className={cn("badge", customer.noShowCount > 0 ? "badge-warning" : "badge-neutral")}
                          title={customer.noShowCount > 0 ? "This customer has missed reservations." : "No missed reservations."}
                        >
                          {customer.noShowCount}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn("badge", isDisabled ? "badge-danger" : "badge-success")}>
                          <span className={cn("status-dot", isDisabled ? "status-dot-warning" : "status-dot-success")} />
                          {isDisabled ? "Disabled" : "Active"}
                        </span>
                      </td>
                      <td className="text-secondary px-4 py-4 text-xs">{formatDateOnly(customer.createdAt)}</td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(customer)}
                            className="btn btn-secondary btn-sm"
                            aria-label={`Edit ${customer.name}`}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setSessionTarget(customer)}
                            className="btn btn-secondary btn-sm"
                            aria-label={`View sessions for ${customer.name}`}
                          >
                            Sessions
                          </button>
                          <button
                            type="button"
                            disabled={toggleStatusMutation.isPending}
                            onClick={() => setConfirmTarget({ customer, action: isDisabled ? "enable" : "disable" })}
                            className={cn("btn btn-sm", isDisabled ? "btn-primary" : "btn-danger-soft")}
                          >
                            {isDisabled ? "Enable" : "Disable"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="border-lavender bg-surface flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4">
          <p className="text-secondary text-xs font-semibold">
            {pagination.total === 0 ? "No records" : `Showing ${rangeStart}–${rangeEnd} of ${pagination.total}`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="btn btn-secondary btn-sm"
            >
              Previous
            </button>
            <span className="text-secondary px-1 text-xs font-bold">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((current) => current + 1)}
              className="btn btn-secondary btn-sm"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      <Modal
        open={Boolean(editingCustomer)}
        onClose={() => setEditingCustomer(null)}
        title="Edit customer account"
        eyebrow="Customer profile"
        subtitle={editingCustomer ? `Managing ${editingCustomer.email}` : undefined}
        size="lg"
      >
        {editingCustomer ? (
          <form
            onSubmit={editForm.handleSubmit((values) => updateMutation.mutate({ id: editingCustomer.id, values }))}
            className="space-y-5"
            noValidate
          >
            {editError ? (
              <div className="alert alert-error" role="alert">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold">Update failed</p>
                    <p className="mt-1 text-xs leading-5">{editError}</p>
                  </div>
                  <button type="button" onClick={() => setEditError(null)} className="btn btn-ghost btn-sm shrink-0">
                    Dismiss
                  </button>
                </div>
              </div>
            ) : null}

            <div>
              <label htmlFor="customer-name" className="field-label">
                Full name
              </label>
              <input
                id="customer-name"
                type="text"
                autoComplete="name"
                className={cn("field mt-2", editForm.formState.errors.name && "field-invalid")}
                aria-invalid={Boolean(editForm.formState.errors.name)}
                aria-describedby={editForm.formState.errors.name ? "customer-name-error" : undefined}
                {...editForm.register("name")}
              />
              {editForm.formState.errors.name ? (
                <p id="customer-name-error" className="field-error">
                  {editForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="customer-email" className="field-label">
                Email address
              </label>
              <input
                id="customer-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                className={cn("field mt-2", editForm.formState.errors.email && "field-invalid")}
                aria-invalid={Boolean(editForm.formState.errors.email)}
                aria-describedby={editForm.formState.errors.email ? "customer-email-error" : undefined}
                {...editForm.register("email")}
              />
              {editForm.formState.errors.email ? (
                <p id="customer-email-error" className="field-error">
                  {editForm.formState.errors.email.message}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="customer-phone" className="field-label">
                  Phone <span className="text-secondary font-semibold normal-case tracking-normal">(optional)</span>
                </label>
                <input
                  id="customer-phone"
                  type="tel"
                  autoComplete="tel"
                  className={cn("field mt-2", editForm.formState.errors.phone && "field-invalid")}
                  aria-invalid={Boolean(editForm.formState.errors.phone)}
                  aria-describedby={editForm.formState.errors.phone ? "customer-phone-error" : undefined}
                  {...editForm.register("phone")}
                />
                {editForm.formState.errors.phone ? (
                  <p id="customer-phone-error" className="field-error">
                    {editForm.formState.errors.phone.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="customer-noshow" className="field-label">
                  No-show count
                </label>
                <input
                  id="customer-noshow"
                  type="number"
                  min={0}
                  max={999}
                  inputMode="numeric"
                  className={cn("field mt-2", editForm.formState.errors.noShowCount && "field-invalid")}
                  aria-invalid={Boolean(editForm.formState.errors.noShowCount)}
                  aria-describedby={editForm.formState.errors.noShowCount ? "customer-noshow-error" : "customer-noshow-hint"}
                  {...editForm.register("noShowCount")}
                />
                {editForm.formState.errors.noShowCount ? (
                  <p id="customer-noshow-error" className="field-error">
                    {editForm.formState.errors.noShowCount.message}
                  </p>
                ) : (
                  <p id="customer-noshow-hint" className="field-hint">
                    Reset to 0 after a successful visit.
                  </p>
                )}
              </div>
            </div>

            <div className="border-lavender rounded-2xl border bg-app p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-heading text-sm font-extrabold">Reset password</p>
                  <p className="text-secondary mt-1 text-xs leading-5">
                    Leave both fields blank to keep the current password.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="btn btn-secondary btn-sm"
                  aria-pressed={showPassword}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="customer-password" className="field-label">
                    New password
                  </label>
                  <input
                    id="customer-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Optional new password"
                    className={cn("field mt-2", editForm.formState.errors.password && "field-invalid")}
                    aria-invalid={Boolean(editForm.formState.errors.password)}
                    aria-describedby={editForm.formState.errors.password ? "customer-password-error" : "customer-password-hint"}
                    {...editForm.register("password")}
                  />
                  {editForm.formState.errors.password ? (
                    <p id="customer-password-error" className="field-error">
                      {editForm.formState.errors.password.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="customer-confirm-password" className="field-label">
                    Confirm new password
                  </label>
                  <input
                    id="customer-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Repeat the new password"
                    className={cn("field mt-2", editForm.formState.errors.confirmPassword && "field-invalid")}
                    aria-invalid={Boolean(editForm.formState.errors.confirmPassword)}
                    aria-describedby={editForm.formState.errors.confirmPassword ? "customer-confirm-error" : undefined}
                    {...editForm.register("confirmPassword")}
                  />
                  {editForm.formState.errors.confirmPassword ? (
                    <p id="customer-confirm-error" className="field-error">
                      {editForm.formState.errors.confirmPassword.message}
                    </p>
                  ) : null}
                </div>
              </div>

              {editPassword ? (
                <>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="strength-track flex-1" aria-hidden="true">
                      {[0, 1, 2, 3].map((index) => (
                        <span key={index} className={cn("strength-segment", index < editStrength.score && "strength-on")} />
                      ))}
                    </div>
                    <span className="text-secondary text-[0.68rem] font-bold">{editStrength.label}</span>
                  </div>
                  <p id="customer-password-hint" className="field-hint">
                    {editStrength.guidance.length > 0
                      ? editStrength.guidance.join(" · ")
                      : "Strong password ready. Saving will revoke active sessions."}
                  </p>
                </>
              ) : null}
            </div>

            <div className="border-lavender flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-secondary text-xs leading-5">
                The account stays enabled unless you disable it separately.
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button type="button" onClick={() => setEditingCustomer(null)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={updateMutation.isPending} className="btn btn-primary">
                  {updateMutation.isPending ? "Saving changes..." : "Save changes"}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </Modal>

      <SessionsModal
        open={Boolean(sessionTarget)}
        accountType="customer"
        accountId={sessionTarget?.id ?? null}
        accountName={sessionTarget?.name ?? ""}
        onClose={() => setSessionTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget) {
            toggleStatusMutation.mutate({
              id: confirmTarget.customer.id,
              disable: confirmTarget.action === "disable",
            });
          }
        }}
        pending={toggleStatusMutation.isPending}
        title={confirmTarget?.action === "disable" ? "Disable this customer account?" : "Re-enable this customer account?"}
        message={
          confirmTarget?.action === "disable"
            ? `${confirmTarget.customer.name} will be signed out immediately and cannot sign in until re-enabled.`
            : `${confirmTarget?.customer.name ?? "This customer"} will be able to sign in and place orders again.`
        }
        confirmLabel={confirmTarget?.action === "disable" ? "Disable account" : "Re-enable account"}
        tone={confirmTarget?.action === "disable" ? "danger" : "primary"}
      />
    </div>
  );
}
