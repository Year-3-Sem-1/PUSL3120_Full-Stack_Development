import type { ReactNode } from "react";
import { cn } from "../../utils/cn.ts";

export type BadgeVariant =
  | "neutral"
  | "accent"
  | "dark"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "outline";

export interface BadgeProps {
  variant?: BadgeVariant;
  dot?: "accent" | "success" | "warning" | "danger" | "info" | "muted" | false;
  className?: string;
  children: ReactNode;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: "badge-neutral",
  accent: "badge-accent",
  dark: "badge-dark",
  success: "badge-success",
  warning: "badge-warning",
  danger: "badge-danger",
  info: "badge-info",
  outline: "badge-outline",
};

const dotClasses: Record<Exclude<NonNullable<BadgeProps["dot"]>, false>, string> = {
  accent: "status-dot",
  success: "status-dot status-dot-success",
  warning: "status-dot status-dot-warning",
  danger: "status-dot status-dot-danger",
  info: "status-dot status-dot-info",
  muted: "status-dot status-dot-muted",
};

export function Badge({ variant = "neutral", dot = false, className, children }: BadgeProps) {
  return (
    <span className={cn("badge", variantClasses[variant], className)}>
      {dot ? <span className={dotClasses[dot]} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
