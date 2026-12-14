import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { FloorTable, HallType } from "../../types/liveFloors.ts";
import { cn } from "../../utils/cn.ts";
import { Modal } from "../Modal.tsx";
import { TrashIcon } from "./FloorIcons.tsx";

const tableFormSchema = z.object({
  label: z
    .string()
    .trim()
    .min(2, "Table ID must be at least 2 characters.")
    .max(30, "Table ID must be 30 characters or less."),
  hallType: z.enum(["walk-in", "reservable"]),
  capacity: z
    .number({ error: "Enter a seat capacity between 1 and 30." })
    .int("Capacity must be a whole number.")
    .min(1, "Minimum capacity is 1 Pax.")
    .max(30, "Maximum capacity is 30 Pax."),
  isActive: z.boolean(),
});

export type TableFormValues = z.infer<typeof tableFormSchema>;

interface TableFormModalProps {
  open: boolean;
  editingTable: FloorTable | null;
  existingLabels: string[];
  onClose: () => void;
  onSubmit: (values: TableFormValues) => void;
  onRequestDelete?: (table: FloorTable) => void;
}

function defaultLabelFor(hallType: HallType, existingLabels: string[]): string {
  const prefix = hallType === "walk-in" ? "W" : "R";
  const used = new Set(existingLabels.map((item) => item.toUpperCase()));
  for (let i = 1; i <= 99; i += 1) {
    const candidate = `${prefix}-${String(i).padStart(2, "0")}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}-01`;
}

export function TableFormModal({
  open,
  editingTable,
  existingLabels,
  onClose,
  onSubmit,
  onRequestDelete,
}: TableFormModalProps) {
  const isEditing = Boolean(editingTable);

  const form = useForm<TableFormValues>({
    resolver: zodResolver(tableFormSchema),
    defaultValues: {
      label: "",
      hallType: "walk-in",
      capacity: 4,
      isActive: true,
    },
  });

  useEffect(() => {
    if (!open) return;
    if (editingTable) {
      form.reset({
        label: editingTable.label,
        hallType: editingTable.hallType,
        capacity: editingTable.capacity,
        isActive: editingTable.isActive,
      });
    } else {
      form.reset({
        label: defaultLabelFor("walk-in", existingLabels),
        hallType: "walk-in",
        capacity: 4,
        isActive: true,
      });
    }
  }, [open, editingTable, existingLabels, form]);

  const watchedLabel = form.watch("label");
  const watchedHall = form.watch("hallType");
  const watchedActive = form.watch("isActive");
  const hasActiveSession = Boolean(editingTable?.session);

  const handleHallChange = (nextHall: HallType) => {
    form.setValue("hallType", nextHall, { shouldValidate: true });
    if (!isEditing) {
      const current = form.getValues("label").trim().toUpperCase();
      if (/^[WR]-\d{2}$/.test(current)) {
        form.setValue("label", defaultLabelFor(nextHall, existingLabels), { shouldValidate: true });
      }
    }
  };

  const handleValidSubmit = (values: TableFormValues) => {
    const normalized = values.label.trim().toUpperCase();
    const duplicate = existingLabels.some(
      (label) =>
        label.toUpperCase() === normalized &&
        label.toUpperCase() !== editingTable?.label.toUpperCase(),
    );
    if (duplicate) {
      form.setError("label", { message: `Table "${normalized}" already exists.` });
      return;
    }
    onSubmit({ ...values, label: normalized });
  };

  const qrSlugPreview = `restora-${(watchedLabel || "table").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow={isEditing ? "Table configuration" : "Floor setup"}
      title={isEditing ? `Edit Table ${editingTable?.label}` : "Add New Table"}
      subtitle={
        isEditing
          ? "Update the table identifier, assigned hall zone, capacity, or availability."
          : "Create a dining table and assign it to Hall A (Walk-In) or Hall B (Reservable)."
      }
      size="sm"
    >
      <form onSubmit={form.handleSubmit(handleValidSubmit)} className="space-y-4">
        <div>
          <label className="field-label" htmlFor="table-hall-select">
            Hall Zone
          </label>
          <div id="table-hall-select" className="mt-2 grid grid-cols-2 gap-2">
            {(
              [
                { value: "walk-in", title: "Hall A – Walk-In", caption: "Instant QR seating" },
                { value: "reservable", title: "Hall B – Reservable", caption: "Advance bookings" },
              ] as const
            ).map((option) => {
              const active = watchedHall === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={hasActiveSession}
                  onClick={() => handleHallChange(option.value)}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-colors",
                    active
                      ? "border-dark bg-lavender-light"
                      : "border-lavender bg-surface hover:bg-app",
                    hasActiveSession && "cursor-not-allowed opacity-60",
                  )}
                >
                  <p className="text-heading text-xs font-extrabold">{option.title}</p>
                  <p className="text-secondary mt-0.5 text-[0.7rem]">{option.caption}</p>
                </button>
              );
            })}
          </div>
          {hasActiveSession ? (
            <p className="field-hint">Hall zone cannot be changed while a dining session is active.</p>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="field-label" htmlFor="table-label-input">
              Table ID
            </label>
            <input
              id="table-label-input"
              type="text"
              placeholder="e.g. W-07"
              className={cn("field mt-2 uppercase", form.formState.errors.label && "field-invalid")}
              {...form.register("label")}
            />
            {form.formState.errors.label ? (
              <p className="field-error">{form.formState.errors.label.message}</p>
            ) : null}
          </div>

          <div>
            <label className="field-label" htmlFor="table-capacity-input">
              Seat Capacity (Pax)
            </label>
            <input
              id="table-capacity-input"
              type="number"
              min={1}
              max={30}
              className={cn("field mt-2", form.formState.errors.capacity && "field-invalid")}
              {...form.register("capacity", { valueAsNumber: true })}
            />
            {form.formState.errors.capacity ? (
              <p className="field-error">{form.formState.errors.capacity.message}</p>
            ) : null}
          </div>
        </div>

        <div className="surface-muted rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-heading text-xs font-extrabold">Table Active</p>
              <p className="text-secondary mt-0.5 text-[0.7rem]">
                {watchedActive
                  ? "Available for walk-in QR scan or reservations."
                  : "Marked Inactive and excluded from live seating."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={watchedActive}
              disabled={hasActiveSession}
              onClick={() => form.setValue("isActive", !watchedActive, { shouldDirty: true })}
              className={cn(
                "relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors",
                watchedActive ? "bg-dark" : "bg-lavender",
                hasActiveSession && "cursor-not-allowed opacity-50",
              )}
            >
              <span
                className={cn(
                  "pointer-events-none inline-block h-5 w-5 rounded-full bg-surface shadow-xs transition-transform",
                  watchedActive ? "translate-x-5" : "translate-x-0",
                )}
              />
            </button>
          </div>
          {hasActiveSession ? (
            <p className="text-secondary mt-2 text-[0.68rem] font-semibold">
              Close the active session before deactivating this table.
            </p>
          ) : null}
        </div>

        <div className="surface-muted rounded-xl px-3.5 py-2.5">
          <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.16em]">
            Generated QR Slug
          </p>
          <p className="font-mono-code text-heading mt-1 text-xs font-bold">{qrSlugPreview}</p>
        </div>

        {editingTable && hasActiveSession ? (
          <p className="text-secondary text-[0.7rem] font-semibold">
            Force-close the active session before deleting this table.
          </p>
        ) : null}

        <div className="border-lavender flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          {editingTable && onRequestDelete ? (
            <button
              type="button"
              disabled={hasActiveSession}
              onClick={() => onRequestDelete(editingTable)}
              className="btn btn-danger-soft"
            >
              <TrashIcon className="h-4 w-4" />
              <span>Delete Table</span>
            </button>
          ) : (
            <span className="hidden sm:block" />
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {isEditing ? "Save Changes" : "Create Table"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
