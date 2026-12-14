import type { ReactNode } from "react";
import { cn } from "../../utils/cn.ts";

export type BadgeVariant = "neutral" | "accent" | "primarySoft" | "dark" | "outline";

export interface BadgeProps {
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: "badge-neutral",
  accent: "badge-accent",
  primarySoft: "badge-primary-soft",
  dark: "badge-dark",
  outline: "badge-outline",
};

export function Badge({ variant = "neutral", dot = false, className, children }: BadgeProps) {
  return (
    <span className={cn("badge", variantClasses[variant], className)}>
      {dot ? <span className="status-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
