import type { ReactNode } from "react";
import { cn } from "../../utils/cn.ts";

export type AlertTone = "info" | "success" | "warning" | "error";

export interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  className?: string;
}

const toneClasses: Record<AlertTone, string> = {
  info: "alert-info",
  success: "alert-success",
  warning: "alert-warning",
  error: "alert-error",
};

export function Alert({ tone = "info", title, children, className }: AlertProps) {
  return (
    <div role="status" className={cn("alert", toneClasses[tone], className)}>
      {title ? <p className="text-heading text-sm font-extrabold tracking-tight">{title}</p> : null}
      <div className={cn("text-xs leading-5", title && "mt-1")}>{children}</div>
    </div>
  );
}
