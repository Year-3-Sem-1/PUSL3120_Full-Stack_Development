import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  createStaff,
  disableStaff,
  enableStaff,
  listStaff,
  updateStaff,
} from "../api/admin.ts";
import { ApiError } from "../api/client.ts";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { Modal } from "../components/Modal.tsx";
import { SessionsModal } from "../components/SessionsModal.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { useDebouncedValue } from "../hooks/useDebouncedValue.ts";
import type { AccountStatusFilter, StaffAccount } from "../types/admin.ts";
import type { StaffRole } from "../types/auth.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError, formatDateOnly, initialsFor, roleLabel } from "../utils/format.ts";
import {
  emailField,
  nameField,
  optionalPasswordField,
  passwordField,
  passwordStrength,
  phoneField,
} from "../utils/validation.ts";

const createStaffSchema = z
  .object({
    name: nameField,
    email: emailField,
    phone: phoneField,
    role: z.enum(["kitchen", "admin"]),
    password: passwordField,
    confirmPassword: z.string().min(1, "Confirm the new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

const editStaffSchema = z
  .object({
    name: nameField,
    email: emailField,
    phone: phoneField,
    role: z.enum(["kitchen", "admin"]),
    password: optionalPasswordField,
    confirmPassword: z.string(),
  })
  .refine((data) => !data.password || data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type CreateStaffForm = z.infer<typeof createStaffSchema>;
type EditStaffForm = z.infer<typeof editStaffSchema>;

const defaultCreateValues: CreateStaffForm = {
  name: "",
  email: "",
  phone: "",
  role: "kitchen",
  password: "",
  confirmPassword: "",
};

function StaffTableSkeleton() {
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
            <div className="skeleton h-5 w-20 rounded-full" />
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

export function StaffPage() {
  const { user: currentAdmin, syncCurrentUser } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | StaffRole>("all");
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>("all");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffAccount | null>(null);
  const [sessionTarget, setSessionTarget] = useState<StaffAccount | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{ member: StaffAccount; action: "disable" | "enable" } | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);

  const staffQuery = useQuery({
    queryKey: ["admin", "staff", { search: debouncedSearch, roleFilter, statusFilter, page }],
    queryFn: () =>
      listStaff({
        search: debouncedSearch.trim() || undefined,
        role: roleFilter === "all" ? undefined : roleFilter,
        status: statusFilter,
        page,
        limit: 10,
      }),
    placeholderData: keepPreviousData,
  });

  const invalidateStaff = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };

  const createForm = useForm<CreateStaffForm>({
    resolver: zodResolver(createStaffSchema),
    defaultValues: defaultCreateValues,
    mode: "onTouched",
  });

  const editForm = useForm<EditStaffForm>({
    resolver: zodResolver(editStaffSchema),
    defaultValues: { ...defaultCreateValues, role: "kitchen" },
    mode: "onTouched",
  });

  const createPassword = createForm.watch("password");
  const editPassword = editForm.watch("password");
  const createStrength = passwordStrength(createPassword);
  const editStrength = passwordStrength(editPassword);

  const createMutation = useMutation({
    mutationFn: (values: CreateStaffForm) =>
      createStaff({
        name: values.name,
        email: values.email,
        phone: values.phone ? values.phone : null,
        role: values.role,
        password: values.password,
      }),
    onSuccess: (created) => {
      toast.success(`Created ${roleLabel(created.role).toLowerCase()} account for ${created.name}.`, {
        description: "The account can sign in immediately with the password you set.",
      });
      createForm.reset(defaultCreateValues);
      setCreateError(null);
      setCreateOpen(false);
      invalidateStaff();
    },
    onError: (error) => {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not create the account. Check the API connection and try again.";
      setCreateError(message);
      toast.error("Account creation failed", { description: message });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: EditStaffForm }) =>
      updateStaff(id, {
        name: values.name,
        email: values.email,
        phone: values.phone ? values.phone : null,
        role: values.role,
        ...(values.password ? { password: values.password } : {}),
      }),
    onSuccess: async (updated) => {
      toast.success(`Updated ${updated.name}.`, {
        description: "Role or password changes revoke active sessions automatically.",
      });
      setEditingMember(null);
      setEditError(null);
      invalidateStaff();
      if (updated.id === currentAdmin?.id) {
        await syncCurrentUser();
      }
    },
    onError: (error) => {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not update the account. Check the API connection and try again.";
      setEditError(message);
      toast.error("Update failed", { description: message });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, disable }: { id: string; disable: boolean }) =>
      disable ? disableStaff(id) : enableStaff(id),
    onSuccess: (updated) => {
      toast.success(
        updated.disabledAt
          ? `${updated.name} has been disabled and signed out.`
          : `${updated.name} has been re-enabled.`,
        { description: updated.disabledAt ? "All active sessions were revoked." : "The account can sign in again." },
      );
      setConfirmTarget(null);
      invalidateStaff();
    },
    onError: (error) => {
      const message = error instanceof ApiError ? describeApiError(error.code) : "We could not update the account status. Try again.";
      toast.error("Status change failed", { description: message });
    },
  });

  const openCreate = () => {
    createForm.reset(defaultCreateValues);
    setCreateError(null);
    setShowCreatePassword(false);
    setCreateOpen(true);
  };

  const openEdit = (member: StaffAccount) => {
    setEditingMember(member);
    setEditError(null);
    setShowEditPassword(false);
    editForm.reset({
      name: member.name,
      email: member.email,
      phone: member.phone ?? "",
      role: member.role,
      password: "",
      confirmPassword: "",
    });
  };

  const clearFilters = () => {
    setSearch("");
    setRoleFilter("all");
    setStatusFilter("all");
    setPage(1);
  };

  const users = staffQuery.data?.users ?? [];
  const pagination = staffQuery.data?.pagination ?? { page: 1, limit: 10, total: 0, totalPages: 1 };
  const rangeStart = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="space-y-6">
      <section className="surface-card animate-fade-up p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <label htmlFor="staff-search" className="field-label">
                Search directory
              </label>
              <input
                id="staff-search"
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
              <label htmlFor="staff-role" className="field-label">
                Role
              </label>
              <select
                id="staff-role"
                value={roleFilter}
                onChange={(event) => {
                  setRoleFilter(event.target.value as "all" | StaffRole);
                  setPage(1);
                }}
                className="field mt-2"
              >
                <option value="all">All roles</option>
                <option value="admin">Administrators</option>
                <option value="kitchen">Kitchen staff</option>
              </select>
            </div>

            <div>
              <label htmlFor="staff-status" className="field-label">
                Status
              </label>
              <select
                id="staff-status"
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

          <button type="button" onClick={openCreate} className="btn btn-primary btn-lg w-full xl:w-auto">
            Create staff account
          </button>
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
          <span className="text-secondary text-xs">Search</span>
        </div>
      </section>

      <section className="surface-card animate-fade-up overflow-hidden" style={{ animationDelay: "60ms" }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[58rem] text-left text-sm">
            <thead>
              <tr className="table-head">
                <th className="px-5 py-3.5 font-extrabold">Staff member</th>
                <th className="px-4 py-3.5 font-extrabold">Phone</th>
                <th className="px-4 py-3.5 font-extrabold">Role</th>
                <th className="px-4 py-3.5 font-extrabold">Status</th>
                <th className="px-4 py-3.5 font-extrabold">Created</th>
                <th className="px-5 py-3.5 text-right font-extrabold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {staffQuery.isLoading ? (
                <StaffTableSkeleton />
              ) : staffQuery.isError ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8">
                    <div className="alert alert-error" role="alert">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-extrabold">We could not load the staff directory.</p>
                          <p className="mt-1 text-xs leading-5">Check the API connection, then try again.</p>
                        </div>
                        <button type="button" onClick={() => void staffQuery.refetch()} className="btn btn-dark btn-sm shrink-0">
                          Try again
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <p className="text-heading text-sm font-extrabold">No staff accounts match your filters</p>
                    <p className="text-secondary mx-auto mt-1 max-w-sm text-xs leading-5">
                      Try a different search term, or clear the filters to see the full directory.
                    </p>
                    <button type="button" onClick={clearFilters} className="btn btn-secondary btn-sm mt-3">
                      Clear filters
                    </button>
                  </td>
                </tr>
              ) : (
                users.map((member) => {
                  const isSelf = member.id === currentAdmin?.id;
                  const isDisabled = Boolean(member.disabledAt);
                  return (
                    <tr key={member.id} className="table-row">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "monogram h-9 w-9 text-[0.65rem]",
                              member.role === "admin" ? "monogram-dark" : "monogram-lavender",
                            )}
                          >
                            {initialsFor(member.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-heading truncate text-sm font-extrabold">{member.name}</p>
                              {isSelf ? <span className="badge badge-neutral">You</span> : null}
                            </div>
                            <p className="text-secondary truncate text-xs">{member.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="text-secondary px-4 py-4 text-xs">{member.phone ?? "Not provided"}</td>
                      <td className="px-4 py-4">
                        <span className={cn("badge", member.role === "admin" ? "badge-dark" : "badge-neutral")}>
                          {roleLabel(member.role)}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className={cn("badge", isDisabled ? "badge-danger" : "badge-success")}>
                          <span className={cn("status-dot", isDisabled ? "status-dot-warning" : "status-dot-success")} />
                          {isDisabled ? "Disabled" : "Active"}
                        </span>
                      </td>
                      <td className="text-secondary px-4 py-4 text-xs">{formatDateOnly(member.createdAt)}</td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(member)}
                            className="btn btn-secondary btn-sm"
                            aria-label={`Edit ${member.name}`}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setSessionTarget(member)}
                            className="btn btn-secondary btn-sm"
                            aria-label={`View sessions for ${member.name}`}
                          >
                            Sessions
                          </button>
                          <button
                            type="button"
                            disabled={isSelf || toggleStatusMutation.isPending}
                            title={isSelf ? "You cannot disable your own account." : undefined}
                            onClick={() => setConfirmTarget({ member, action: isDisabled ? "enable" : "disable" })}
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
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create staff account"
        eyebrow="Staff provisioning"
        subtitle="Create a kitchen or administrator account. The new account can sign in immediately."
        size="lg"
      >
        <form onSubmit={createForm.handleSubmit((values) => createMutation.mutate(values))} className="space-y-5" noValidate>
          {createError ? (
            <div className="alert alert-error" role="alert">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-extrabold">Account creation failed</p>
                  <p className="mt-1 text-xs leading-5">{createError}</p>
                </div>
                <button type="button" onClick={() => setCreateError(null)} className="btn btn-ghost btn-sm shrink-0">
                  Dismiss
                </button>
              </div>
            </div>
          ) : null}

          <div>
            <label htmlFor="create-name" className="field-label">
              Full name
            </label>
            <input
              id="create-name"
              type="text"
              autoComplete="name"
              placeholder="Enter the name"
              className={cn("field mt-2", createForm.formState.errors.name && "field-invalid")}
              aria-invalid={Boolean(createForm.formState.errors.name)}
              aria-describedby={createForm.formState.errors.name ? "create-name-error" : undefined}
              {...createForm.register("name")}
            />
            {createForm.formState.errors.name ? (
              <p id="create-name-error" className="field-error">
                {createForm.formState.errors.name.message}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="create-email" className="field-label">
              Email address
            </label>
            <input
              id="create-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Enter email address"
              className={cn("field mt-2", createForm.formState.errors.email && "field-invalid")}
              aria-invalid={Boolean(createForm.formState.errors.email)}
              aria-describedby={createForm.formState.errors.email ? "create-email-error" : undefined}
              {...createForm.register("email")}
            />
            {createForm.formState.errors.email ? (
              <p id="create-email-error" className="field-error">
                {createForm.formState.errors.email.message}
              </p>
            ) : (
              <p className="field-hint">Use a unique email address.</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="create-phone" className="field-label">
                Phone <span className="text-secondary font-semibold normal-case tracking-normal">(optional)</span>
              </label>
              <input
                id="create-phone"
                type="tel"
                autoComplete="tel"
                placeholder="Enter the mobile number"
                className={cn("field mt-2", createForm.formState.errors.phone && "field-invalid")}
                aria-invalid={Boolean(createForm.formState.errors.phone)}
                aria-describedby={createForm.formState.errors.phone ? "create-phone-error" : undefined}
                {...createForm.register("phone")}
              />
              {createForm.formState.errors.phone ? (
                <p id="create-phone-error" className="field-error">
                  {createForm.formState.errors.phone.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="create-role" className="field-label">
                Role
              </label>
              <select id="create-role" className="field mt-2" {...createForm.register("role")}>
                <option value="kitchen">Kitchen staff</option>
                <option value="admin">Administrator</option>
              </select>
              <p className="field-hint">Administrators can manage staff, customers, and sessions.</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="create-password" className="field-label">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowCreatePassword((visible) => !visible)}
                  className="text-secondary hover:text-heading text-xs font-bold transition"
                  aria-pressed={showCreatePassword}
                >
                  {showCreatePassword ? "Hide" : "Show"}
                </button>
              </div>
              <input
                id="create-password"
                type={showCreatePassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Minimum 12 characters"
                className={cn("field mt-2", createForm.formState.errors.password && "field-invalid")}
                aria-invalid={Boolean(createForm.formState.errors.password)}
                aria-describedby={createForm.formState.errors.password ? "create-password-error" : "create-password-hint"}
                {...createForm.register("password")}
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="strength-track flex-1" aria-hidden="true">
                  {[0, 1, 2, 3].map((index) => (
                    <span key={index} className={cn("strength-segment", index < createStrength.score && "strength-on")} />
                  ))}
                </div>
                <span className="text-secondary text-[0.68rem] font-bold">{createStrength.label}</span>
              </div>
              {createForm.formState.errors.password ? (
                <p id="create-password-error" className="field-error">
                  {createForm.formState.errors.password.message}
                </p>
              ) : (
                <p id="create-password-hint" className="field-hint">
                  {createStrength.guidance.length > 0
                    ? createStrength.guidance.join(" · ")
                    : "Strong password ready. Store it somewhere safe."}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="create-confirm-password" className="field-label">
                Confirm password
              </label>
              <input
                id="create-confirm-password"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat the password"
                className={cn("field mt-2", createForm.formState.errors.confirmPassword && "field-invalid")}
                aria-invalid={Boolean(createForm.formState.errors.confirmPassword)}
                aria-describedby={createForm.formState.errors.confirmPassword ? "create-confirm-error" : undefined}
                {...createForm.register("confirmPassword")}
              />
              {createForm.formState.errors.confirmPassword ? (
                <p id="create-confirm-error" className="field-error">
                  {createForm.formState.errors.confirmPassword.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="border-lavender flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-secondary text-xs leading-5">Passwords are hashed by the API before storage.</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" onClick={() => setCreateOpen(false)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={createMutation.isPending} className="btn btn-primary">
                {createMutation.isPending ? "Creating account..." : "Create account"}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title="Edit staff account"
        eyebrow="Account settings"
        subtitle={
          editingMember
            ? `Changing the role or password for ${editingMember.email} revokes all active sessions.`
            : undefined
        }
        size="lg"
      >
        {editingMember ? (
          <form
            onSubmit={editForm.handleSubmit((values) => updateMutation.mutate({ id: editingMember.id, values }))}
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
              <label htmlFor="edit-name" className="field-label">
                Full name
              </label>
              <input
                id="edit-name"
                type="text"
                autoComplete="name"
                className={cn("field mt-2", editForm.formState.errors.name && "field-invalid")}
                aria-invalid={Boolean(editForm.formState.errors.name)}
                aria-describedby={editForm.formState.errors.name ? "edit-name-error" : undefined}
                {...editForm.register("name")}
              />
              {editForm.formState.errors.name ? (
                <p id="edit-name-error" className="field-error">
                  {editForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="edit-email" className="field-label">
                Email address
              </label>
              <input
                id="edit-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                className={cn("field mt-2", editForm.formState.errors.email && "field-invalid")}
                aria-invalid={Boolean(editForm.formState.errors.email)}
                aria-describedby={editForm.formState.errors.email ? "edit-email-error" : undefined}
                {...editForm.register("email")}
              />
              {editForm.formState.errors.email ? (
                <p id="edit-email-error" className="field-error">
                  {editForm.formState.errors.email.message}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-phone" className="field-label">
                  Phone <span className="text-secondary font-semibold normal-case tracking-normal">(optional)</span>
                </label>
                <input
                  id="edit-phone"
                  type="tel"
                  autoComplete="tel"
                  className={cn("field mt-2", editForm.formState.errors.phone && "field-invalid")}
                  aria-invalid={Boolean(editForm.formState.errors.phone)}
                  aria-describedby={editForm.formState.errors.phone ? "edit-phone-error" : undefined}
                  {...editForm.register("phone")}
                />
                {editForm.formState.errors.phone ? (
                  <p id="edit-phone-error" className="field-error">
                    {editForm.formState.errors.phone.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="edit-role" className="field-label">
                  Role
                </label>
                <select
                  id="edit-role"
                  disabled={editingMember.id === currentAdmin?.id}
                  className={cn("field mt-2", editForm.formState.errors.role && "field-invalid")}
                  {...editForm.register("role")}
                >
                  <option value="kitchen">Kitchen staff</option>
                  <option value="admin">Administrator</option>
                </select>
                {editingMember.id === currentAdmin?.id ? (
                  <p className="field-hint">You cannot change your own role while signed in.</p>
                ) : (
                  <p className="field-hint">Role changes revoke all active sessions.</p>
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
                  onClick={() => setShowEditPassword((visible) => !visible)}
                  className="btn btn-secondary btn-sm"
                  aria-pressed={showEditPassword}
                >
                  {showEditPassword ? "Hide" : "Show"}
                </button>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-password" className="field-label">
                    New password
                  </label>
                  <input
                    id="edit-password"
                    type={showEditPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Optional new password"
                    className={cn("field mt-2", editForm.formState.errors.password && "field-invalid")}
                    aria-invalid={Boolean(editForm.formState.errors.password)}
                    aria-describedby={editForm.formState.errors.password ? "edit-password-error" : "edit-password-hint"}
                    {...editForm.register("password")}
                  />
                  {editForm.formState.errors.password ? (
                    <p id="edit-password-error" className="field-error">
                      {editForm.formState.errors.password.message}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="edit-confirm-password" className="field-label">
                    Confirm new password
                  </label>
                  <input
                    id="edit-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Repeat the new password"
                    className={cn("field mt-2", editForm.formState.errors.confirmPassword && "field-invalid")}
                    aria-invalid={Boolean(editForm.formState.errors.confirmPassword)}
                    aria-describedby={editForm.formState.errors.confirmPassword ? "edit-confirm-error" : undefined}
                    {...editForm.register("confirmPassword")}
                  />
                  {editForm.formState.errors.confirmPassword ? (
                    <p id="edit-confirm-error" className="field-error">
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
                  <p id="edit-password-hint" className="field-hint">
                    {editStrength.guidance.length > 0
                      ? editStrength.guidance.join(" · ")
                      : "Strong password ready. Saving will revoke active sessions."}
                  </p>
                </>
              ) : null}
            </div>

            <div className="border-lavender flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-secondary text-xs leading-5">
                {editingMember.id === currentAdmin?.id
                  ? "Changes to your own profile are reflected immediately."
                  : "The account stays enabled unless you disable it separately."}
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button type="button" onClick={() => setEditingMember(null)} className="btn btn-secondary">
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
        accountType="staff"
        accountId={sessionTarget?.id ?? null}
        accountName={sessionTarget ? `${sessionTarget.name} (${roleLabel(sessionTarget.role)})` : ""}
        onClose={() => setSessionTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget) {
            toggleStatusMutation.mutate({
              id: confirmTarget.member.id,
              disable: confirmTarget.action === "disable",
            });
          }
        }}
        pending={toggleStatusMutation.isPending}
        title={confirmTarget?.action === "disable" ? "Disable this staff account?" : "Re-enable this staff account?"}
        message={
          confirmTarget?.action === "disable"
            ? `${confirmTarget.member.name} will be signed out immediately and cannot sign in until re-enabled.`
            : `${confirmTarget?.member.name ?? "This account"} will be able to sign in again with their existing password.`
        }
        confirmLabel={confirmTarget?.action === "disable" ? "Disable account" : "Re-enable account"}
        tone={confirmTarget?.action === "disable" ? "danger" : "primary"}
      />
    </div>
  );
}
