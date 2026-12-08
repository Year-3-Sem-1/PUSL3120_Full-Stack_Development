import { cn } from "../../utils/cn.ts";
import { Modal } from "./Modal.tsx";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "dark" | "danger";
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

const toneClasses = {
  primary: "btn-primary",
  dark: "btn-dark",
  danger: "btn-danger-soft",
} as const;

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "primary",
  pending = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} eyebrow="Please confirm" size="sm">
      <p className="text-secondary text-sm leading-6">{message}</p>

      <div className="border-lavender mt-6 flex flex-col-reverse gap-2 border-t pt-5 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className="btn btn-secondary" disabled={pending}>
          {cancelLabel}
        </button>
        <button type="button" onClick={onConfirm} className={cn("btn", toneClasses[tone])} disabled={pending}>
          {pending ? "Working..." : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
