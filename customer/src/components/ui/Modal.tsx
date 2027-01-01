import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../utils/cn.ts";

type ModalSize = "sm" | "md" | "lg" | "xl";

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  size?: ModalSize;
  onClose: () => void;
  children: ReactNode;
}

const sizeClasses: Record<ModalSize, string> = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
};

let openModalCount = 0;
let savedBodyOverflow = "";

export function Modal({ open, title, subtitle, eyebrow, size = "md", onClose, children }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (openModalCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openModalCount += 1;

    const focusTimer = window.setTimeout(() => panelRef.current?.focus(), 20);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) return;

      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = savedBodyOverflow;
      }
      previouslyFocused?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-6">
      <button type="button" aria-label="Close dialog" onClick={onClose} className="modal-overlay absolute inset-0" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? descriptionId : undefined}
        className={cn(
          "surface-card animate-fade-up relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden outline-none",
          sizeClasses[size],
        )}
      >
        <header className="border-lavender flex items-start justify-between gap-4 border-b px-5 py-5 sm:px-6">
          <div className="min-w-0">
            {eyebrow ? (
              <p className="text-secondary text-[0.65rem] font-extrabold uppercase tracking-[0.18em]">{eyebrow}</p>
            ) : null}
            <h2 id={titleId} className={cn("text-heading text-lg font-extrabold tracking-tight", eyebrow && "mt-1")}>
              {title}
            </h2>
            {subtitle ? (
              <p id={descriptionId} className="text-secondary mt-1 text-xs leading-5">
                {subtitle}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={onClose} className="btn btn-secondary btn-sm shrink-0">
            Close
          </button>
        </header>

        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
