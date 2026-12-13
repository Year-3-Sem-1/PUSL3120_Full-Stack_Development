import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ApiError } from "../../api/client.ts";
import { uploadMenuImage } from "../../api/menu.ts";
import type { MenuCategory, MenuItem } from "../../types/menu.ts";
import { cn } from "../../utils/cn.ts";
import { describeApiError } from "../../utils/format.ts";
import { Modal } from "../Modal.tsx";
import { StockSwitch } from "./StockSwitch.tsx";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const SUGGESTED_TAGS = ["Spicy", "Popular", "Vegetarian", "Vegan", "Gluten-Free", "Chef's Special"];

const dishSchema = z.object({
  categoryId: z.string().min(1, "Select a category."),
  name: z
    .string()
    .trim()
    .min(1, "Enter a dish name.")
    .max(120, "Use 120 characters or fewer."),
  description: z.string().trim().max(500, "Use 500 characters or fewer."),
  priceLkr: z
    .string()
    .trim()
    .min(1, "Enter a price in LKR.")
    .refine((value) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1_000_000;
    }, "Enter a valid amount between 0 and 1,000,000."),
  imageUrl: z
    .string()
    .trim()
    .max(512, "Use 512 characters or fewer.")
    .refine((value) => {
      if (!value) return true;
      try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    }, "Enter a valid http:// or https:// image URL."),
  isAvailable: z.boolean(),
});

type DishFormValues = z.infer<typeof dishSchema>;

interface DishModalProps {
  open: boolean;
  categories: MenuCategory[];
  defaultCategoryId: string;
  editingDish: MenuItem | null;
  pending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (values: {
    categoryId: string;
    name: string;
    description: string;
    priceLkr: number;
    imageUrl: string | null;
    dietaryTags: string[];
    isAvailable: boolean;
  }) => void;
}

export function DishModal({
  open,
  categories,
  defaultCategoryId,
  editingDish,
  pending,
  errorMessage,
  onClose,
  onSubmit,
}: DishModalProps) {
  const categoryInputId = useId();
  const nameInputId = useId();
  const priceInputId = useId();
  const descriptionInputId = useId();
  const imageInputId = useId();
  const fileInputId = useId();
  const tagInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tags, setTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState("");
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [failedPreviewSrc, setFailedPreviewSrc] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const form = useForm<DishFormValues>({
    resolver: zodResolver(dishSchema),
    defaultValues: {
      categoryId: defaultCategoryId,
      name: "",
      description: "",
      priceLkr: "",
      imageUrl: "",
      isAvailable: true,
    },
    mode: "onTouched",
  });

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const uploadMutation = useMutation({
    mutationFn: uploadMenuImage,
    onSuccess: (uploadedUrl) => {
      form.setValue("imageUrl", uploadedUrl, { shouldValidate: true, shouldDirty: true });
      setFailedPreviewSrc(null);
      setLocalPreviewUrl(null);
      setUploadError(null);
      toast.success("Dish image uploaded.");
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not upload the image. Try again.";
      setUploadError(message);
      setLocalPreviewUrl(null);
      toast.error("Image upload failed", { description: message });
    },
  });

  useEffect(() => {
    if (!open) return;
    setFailedPreviewSrc(null);
    setLocalPreviewUrl(null);
    setUploadError(null);
    setCustomTag("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (editingDish) {
      setTags(editingDish.dietaryTags);
      form.reset({
        categoryId: editingDish.categoryId,
        name: editingDish.name,
        description: editingDish.description,
        priceLkr: String(editingDish.priceLkr),
        imageUrl: editingDish.imageUrl ?? "",
        isAvailable: editingDish.isAvailable,
      });
    } else {
      setTags([]);
      form.reset({
        categoryId: defaultCategoryId || categories[0]?.id || "",
        name: "",
        description: "",
        priceLkr: "",
        imageUrl: "",
        isAvailable: true,
      });
    }
  }, [open, editingDish, defaultCategoryId, categories, form]);

  const imageUrlValue = form.watch("imageUrl").trim();
  const isAvailable = form.watch("isAvailable");
  const previewSrc = localPreviewUrl || imageUrlValue;
  const showPreview = Boolean(previewSrc) && failedPreviewSrc !== previewSrc;

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      setUploadError("Upload a JPG, PNG, WebP, GIF, or AVIF image.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError("Image must be 5 MB or smaller.");
      return;
    }

    setUploadError(null);
    setFailedPreviewSrc(null);
    const objectUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(objectUrl);
    uploadMutation.mutate(file);
  };

  const handleRemoveImage = () => {
    setLocalPreviewUrl(null);
    setFailedPreviewSrc(null);
    setUploadError(null);
    form.setValue("imageUrl", "", { shouldValidate: true, shouldDirty: true });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const toggleTag = (tag: string) => {
    const normalized = tag.trim();
    if (!normalized) return;
    setTags((prev) => {
      const exists = prev.some((item) => item.toLowerCase() === normalized.toLowerCase());
      if (exists) {
        return prev.filter((item) => item.toLowerCase() !== normalized.toLowerCase());
      }
      if (prev.length >= 10) return prev;
      return [...prev, normalized];
    });
  };

  const addCustomTag = () => {
    const trimmed = customTag.trim();
    if (!trimmed || trimmed.length > 30) return;
    if (!tags.some((item) => item.toLowerCase() === trimmed.toLowerCase()) && tags.length < 10) {
      setTags((prev) => [...prev, trimmed]);
    }
    setCustomTag("");
  };

  const handleFormSubmit = form.handleSubmit((values) => {
    onSubmit({
      categoryId: values.categoryId,
      name: values.name,
      description: values.description,
      priceLkr: Math.round(Number(values.priceLkr) * 100) / 100,
      imageUrl: values.imageUrl ? values.imageUrl : null,
      dietaryTags: tags,
      isAvailable: values.isAvailable,
    });
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Menu item"
      title={editingDish ? `Edit ${editingDish.name}` : "Add new dish"}
      subtitle="Configure pricing in LKR, dietary tags, thumbnail image, and live stock availability."
      size="md"
    >
      <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
        {errorMessage ? (
          <div role="alert" className="alert alert-error font-semibold">
            {errorMessage}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={categoryInputId} className="field-label">
              Category <span aria-hidden="true">*</span>
            </label>
            <select
              id={categoryInputId}
              aria-invalid={Boolean(form.formState.errors.categoryId)}
              {...form.register("categoryId")}
              className={cn("field mt-2", form.formState.errors.categoryId && "field-invalid")}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name} {!category.isActive ? "(Hidden)" : ""}
                </option>
              ))}
            </select>
            {form.formState.errors.categoryId ? (
              <p className="field-error">{form.formState.errors.categoryId.message}</p>
            ) : null}
          </div>

          <div>
            <label htmlFor={priceInputId} className="field-label">
              Price (LKR) <span aria-hidden="true">*</span>
            </label>
            <input
              id={priceInputId}
              type="text"
              inputMode="decimal"
              required
              aria-invalid={Boolean(form.formState.errors.priceLkr)}
              placeholder="1450"
              {...form.register("priceLkr")}
              className={cn("field mt-2 tabular-nums", form.formState.errors.priceLkr && "field-invalid")}
            />
            {form.formState.errors.priceLkr ? (
              <p className="field-error">{form.formState.errors.priceLkr.message}</p>
            ) : null}
          </div>
        </div>

        <div>
          <label htmlFor={nameInputId} className="field-label">
            Dish name <span aria-hidden="true">*</span>
          </label>
          <input
            id={nameInputId}
            type="text"
            maxLength={120}
            required
            aria-invalid={Boolean(form.formState.errors.name)}
            placeholder="e.g. Chicken Kottu"
            {...form.register("name")}
            className={cn("field mt-2", form.formState.errors.name && "field-invalid")}
          />
          {form.formState.errors.name ? (
            <p className="field-error">{form.formState.errors.name.message}</p>
          ) : null}
        </div>

        <div>
          <label htmlFor={descriptionInputId} className="field-label">
            Description
          </label>
          <textarea
            id={descriptionInputId}
            rows={3}
            maxLength={500}
            aria-invalid={Boolean(form.formState.errors.description)}
            placeholder="Traditional shredded parotta with chicken, vegetables, and spiced gravy."
            {...form.register("description")}
            className={cn("field mt-2 resize-y", form.formState.errors.description && "field-invalid")}
          />
          {form.formState.errors.description ? (
            <p className="field-error">{form.formState.errors.description.message}</p>
          ) : null}
        </div>

        <fieldset className="border-lavender rounded-2xl border bg-app p-4">
          <legend className="field-label px-1">Dish image</legend>

          <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="dish-thumb relative h-24 w-24 shrink-0 rounded-2xl">
              {showPreview && previewSrc ? (
                <img
                  src={previewSrc}
                  alt="Dish preview"
                  className="h-full w-full object-cover"
                  onError={() => setFailedPreviewSrc(previewSrc)}
                />
              ) : (
                <div className="text-secondary flex flex-col items-center justify-center gap-1 px-2 text-center">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    className="h-6 w-6 opacity-70"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M4 17h16M6 17a6 6 0 0 1 12 0M12 11V8m-2 0h4"
                    />
                  </svg>
                  <span className="text-[0.62rem] font-extrabold uppercase tracking-wider">Preview</span>
                </div>
              )}

              {uploadMutation.isPending ? (
                <div className="bg-dark/70 text-inverse absolute inset-0 flex items-center justify-center text-[0.68rem] font-extrabold">
                  Uploading...
                </div>
              ) : null}
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  onChange={handleFileChange}
                  disabled={uploadMutation.isPending || pending}
                  className="visually-hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadMutation.isPending || pending}
                  className="btn btn-secondary btn-sm"
                >
                  {uploadMutation.isPending
                    ? "Uploading image..."
                    : previewSrc
                      ? "Replace image"
                      : "Upload image"}
                </button>

                {previewSrc ? (
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    disabled={uploadMutation.isPending || pending}
                    className="btn btn-ghost btn-sm"
                  >
                    Remove
                  </button>
                ) : null}
              </div>

              {uploadError ? (
                <p role="alert" className="field-error">
                  {uploadError}
                </p>
              ) : (
                <p className="field-hint mt-0">
                  Upload JPG, PNG, WebP, GIF, or AVIF (max 5 MB) to Azure Blob Storage, or paste an image URL below.
                </p>
              )}

              <div>
                <label htmlFor={imageInputId} className="visually-hidden">
                  Dish thumbnail URL
                </label>
                <input
                  id={imageInputId}
                  type="url"
                  maxLength={512}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={uploadMutation.isPending}
                  aria-invalid={Boolean(form.formState.errors.imageUrl)}
                  placeholder="https://..."
                  {...form.register("imageUrl", {
                    onChange: () => {
                      setLocalPreviewUrl(null);
                      setFailedPreviewSrc(null);
                      setUploadError(null);
                    },
                  })}
                  className={cn("field py-2 text-xs", form.formState.errors.imageUrl && "field-invalid")}
                />
                {form.formState.errors.imageUrl ? (
                  <p className="field-error">{form.formState.errors.imageUrl.message}</p>
                ) : null}
              </div>
            </div>
          </div>
        </fieldset>

        <fieldset className="border-lavender rounded-2xl border bg-app p-4">
          <legend className="field-label px-1">Dietary &amp; highlight tags</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {SUGGESTED_TAGS.map((tag) => {
              const selected = tags.some((item) => item.toLowerCase() === tag.toLowerCase());
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleTag(tag)}
                  className={cn(
                    "badge transition-colors",
                    selected ? "badge-accent" : "badge-neutral hover:border-primary",
                  )}
                >
                  {selected ? `✓ ${tag}` : `+ ${tag}`}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex gap-2">
            <label htmlFor={tagInputId} className="visually-hidden">
              Add custom tag
            </label>
            <input
              id={tagInputId}
              type="text"
              maxLength={30}
              value={customTag}
              onChange={(event) => setCustomTag(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  addCustomTag();
                }
              }}
              placeholder="Add custom tag (e.g. Nut-Free)..."
              className="field py-2 text-xs"
            />
            <button type="button" onClick={addCustomTag} className="btn btn-secondary btn-sm shrink-0">
              Add tag
            </button>
          </div>

          {tags.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <span key={tag} className="badge badge-dark gap-1.5">
                  {tag}
                  <button
                    type="button"
                    aria-label={`Remove ${tag} tag`}
                    onClick={() => toggleTag(tag)}
                    className="opacity-80 hover:opacity-100"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </fieldset>

        <div className="border-lavender flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface px-4 py-3">
          <div>
            <p className="text-heading text-xs font-extrabold uppercase tracking-wider">Instant stock status</p>
            <p className="text-secondary mt-0.5 text-xs">
              Toggle availability on the customer menu immediately.
            </p>
          </div>
          <StockSwitch
            checked={isAvailable}
            label="Dish stock availability"
            onChange={(checked) => form.setValue("isAvailable", checked)}
          />
        </div>

        <div className="border-lavender flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            disabled={pending || uploadMutation.isPending}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={pending || uploadMutation.isPending}
          >
            {uploadMutation.isPending
              ? "Waiting for upload..."
              : pending
                ? "Saving..."
                : editingDish
                  ? "Save dish"
                  : "Add dish"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
