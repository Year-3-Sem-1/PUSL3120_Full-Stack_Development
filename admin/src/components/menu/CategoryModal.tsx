import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { MenuCategory } from "../../types/menu.ts";
import { cn } from "../../utils/cn.ts";
import { Modal } from "../Modal.tsx";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a category name.")
    .max(80, "Use 80 characters or fewer."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .max(80, "Use 80 characters or fewer.")
    .refine(
      (value) => value.length === 0 || slugPattern.test(value),
      "Use lowercase letters, numbers, and hyphens only.",
    ),
  isActive: z.boolean(),
});

export type CategoryFormValues = z.infer<typeof categorySchema>;

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

interface CategoryModalProps {
  open: boolean;
  editingCategory: MenuCategory | null;
  pending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (values: { name: string; slug?: string; isActive: boolean }) => void;
}

export function CategoryModal({
  open,
  editingCategory,
  pending,
  errorMessage,
  onClose,
  onSubmit,
}: CategoryModalProps) {
  const formId = useId();
  const nameId = useId();
  const slugId = useId();
  const slugHintId = useId();
  const [slugEditedManually, setSlugEditedManually] = useState(false);

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: "",
      slug: "",
      isActive: true,
    },
    mode: "onTouched",
  });

  useEffect(() => {
    if (!open) return;
    if (editingCategory) {
      setSlugEditedManually(true);
      form.reset({
        name: editingCategory.name,
        slug: editingCategory.slug,
        isActive: editingCategory.isActive,
      });
    } else {
      setSlugEditedManually(false);
      form.reset({
        name: "",
        slug: "",
        isActive: true,
      });
    }
  }, [open, editingCategory, form]);

  const isActive = form.watch("isActive");
  const nameValue = form.watch("name");

  useEffect(() => {
    if (!editingCategory && !slugEditedManually) {
      form.setValue("slug", toSlug(nameValue), { shouldValidate: false });
    }
  }, [nameValue, editingCategory, slugEditedManually, form]);

  const handleFormSubmit = form.handleSubmit((values) => {
    onSubmit({
      name: values.name,
      slug: values.slug || undefined,
      isActive: values.isActive,
    });
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Menu structure"
      title={editingCategory ? `Edit ${editingCategory.name}` : "Add menu category"}
      subtitle={
        editingCategory
          ? "Update the category name, URL slug, or customer visibility."
          : "Create a menu section such as Starters, Main Courses, or Beverages."
      }
      size="sm"
    >
      <form id={formId} onSubmit={handleFormSubmit} className="space-y-4" noValidate>
        {errorMessage ? (
          <div role="alert" className="alert alert-error font-semibold">
            {errorMessage}
          </div>
        ) : null}

        <div>
          <label htmlFor={nameId} className="field-label">
            Category name <span aria-hidden="true">*</span>
          </label>
          <input
            id={nameId}
            type="text"
            maxLength={80}
            required
            aria-invalid={Boolean(form.formState.errors.name)}
            placeholder="e.g. Main Courses"
            {...form.register("name")}
            className={cn("field mt-2", form.formState.errors.name && "field-invalid")}
          />
          {form.formState.errors.name ? (
            <p className="field-error">{form.formState.errors.name.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor={slugId} className="field-label">
            URL slug
          </label>
          <input
            id={slugId}
            type="text"
            maxLength={80}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={slugHintId}
            aria-invalid={Boolean(form.formState.errors.slug)}
            placeholder="main-courses"
            {...form.register("slug", {
              onChange: () => setSlugEditedManually(true),
            })}
            className={cn("field font-mono-code mt-2 text-xs", form.formState.errors.slug && "field-invalid")}
          />
          <p id={slugHintId} className="field-hint">
            Lowercase letters, numbers, and hyphens only. Leave blank to auto-generate.
          </p>
          {form.formState.errors.slug ? (
            <p className="field-error">{form.formState.errors.slug.message}</p>
          ) : null}
        </div>

        <fieldset className="border-lavender rounded-2xl border bg-app p-3.5">
          <legend className="field-label px-1">Visibility status</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors",
                isActive
                  ? "border-primary bg-surface text-heading"
                  : "border-lavender bg-surface/60 text-secondary",
              )}
            >
              <input
                type="radio"
                name="category-visibility"
                checked={isActive}
                onChange={() => form.setValue("isActive", true)}
                className="accent-[var(--color-primary)]"
              />
              <span>Active</span>
            </label>

            <label
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors",
                !isActive
                  ? "border-dark bg-surface text-heading"
                  : "border-lavender bg-surface/60 text-secondary",
              )}
            >
              <input
                type="radio"
                name="category-visibility"
                checked={!isActive}
                onChange={() => form.setValue("isActive", false)}
                className="accent-[var(--color-dark)]"
              />
              <span>Hidden</span>
            </label>
          </div>
          <p className="field-hint">
            Hidden categories stay saved in admin but are concealed from the customer menu.
          </p>
        </fieldset>

        <div className="border-lavender flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="btn btn-secondary" disabled={pending}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? "Saving..." : editingCategory ? "Save category" : "Create category"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
