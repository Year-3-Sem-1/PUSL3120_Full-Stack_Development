import type { ReactNode } from "react";
import { cn } from "../../utils/cn.ts";
import { Badge } from "./Badge.tsx";
import { Button } from "./Button.tsx";

export interface MenuItemCardProps {
  title: string;
  description: string;
  unitPrice: number;
  category: string;
  prepTime: string;
  dietary?: string;
  icon?: ReactNode;
  quantity?: number;
  onQuantityChange?: (next: number) => void;
  onAdd?: () => void;
  className?: string;
}

export function MenuItemCard({
  title,
  description,
  unitPrice,
  category,
  prepTime,
  dietary,
  icon,
  quantity = 1,
  onQuantityChange,
  onAdd,
  className,
}: MenuItemCardProps) {
  const total = (unitPrice * quantity).toFixed(2);

  return (
    <article className={cn("surface-card flex flex-col justify-between p-5 sm:p-6", className)}>
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="bg-lavender-light text-heading flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-extrabold">
              {icon ?? category.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <h4 className="text-heading text-base font-extrabold tracking-tight">{title}</h4>
              <p className="text-secondary mt-0.5 text-xs">
                {category} · {prepTime}
              </p>
            </div>
          </div>
          <span className="text-heading shrink-0 text-base font-extrabold tabular-nums">
            ${unitPrice.toFixed(2)}
          </span>
        </div>

        <p className="text-secondary mt-3.5 text-xs leading-5">{description}</p>
      </div>

      <div className="border-lavender mt-5 flex items-center justify-between gap-3 border-t pt-4">
        <div className="flex items-center gap-2">
          {onQuantityChange ? (
            <div className="border-lavender bg-app inline-flex items-center rounded-full border">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => onQuantityChange(Math.max(1, quantity - 1))}
                className="text-heading hover:bg-lavender-light flex h-8 w-8 items-center justify-center rounded-l-full text-sm font-bold transition-colors"
              >
                −
              </button>
              <span className="text-heading min-w-[1.75rem] text-center text-xs font-bold tabular-nums">{quantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => onQuantityChange(quantity + 1)}
                className="text-heading hover:bg-lavender-light flex h-8 w-8 items-center justify-center rounded-r-full text-sm font-bold transition-colors"
              >
                +
              </button>
            </div>
          ) : null}
          {dietary ? <Badge variant="success">{dietary}</Badge> : null}
        </div>

        <Button size="sm" variant="primary" className="rounded-full px-4" onClick={onAdd}>
          Add · ${total}
        </Button>
      </div>
    </article>
  );
}

export interface KitchenTicketItem {
  id: string;
  qty: number;
  name: string;
  note?: string;
}

export interface KitchenTicketCardProps {
  orderId: string;
  tableLabel: string;
  serverName: string;
  station: string;
  elapsed: string;
  status: "queued" | "preparing" | "hold" | "ready";
  items: KitchenTicketItem[];
  checkedIds?: string[];
  onToggleItem?: (id: string) => void;
  onHold?: () => void;
  onReady?: () => void;
  className?: string;
}

const ticketBadge = {
  queued: { label: "Order Placed", variant: "info" as const },
  preparing: { label: "Preparing", variant: "warning" as const },
  hold: { label: "On Hold", variant: "danger" as const },
  ready: { label: "Ready", variant: "success" as const },
} as const;

export function KitchenTicketCard({
  orderId,
  tableLabel,
  serverName,
  station,
  elapsed,
  status,
  items,
  checkedIds = [],
  onToggleItem,
  onHold,
  onReady,
  className,
}: KitchenTicketCardProps) {
  const badge = ticketBadge[status];

  return (
    <article className={cn("surface-card flex flex-col justify-between p-5 sm:p-6", className)}>
      <div>
        <div className="border-lavender flex items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-3">
            <span className="bg-lavender-light text-heading flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold">
              {tableLabel.replace(/\D+/g, "") ? `T${tableLabel.replace(/\D+/g, "")}` : "KT"}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-heading text-sm font-extrabold">{orderId}</span>
                <span className="text-secondary text-xs">· {tableLabel}</span>
              </div>
              <p className="text-secondary mt-0.5 text-xs">
                {station} · {serverName}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1">
            <Badge variant={badge.variant}>{badge.label}</Badge>
            <span className="font-mono-code text-secondary text-[0.7rem] font-semibold tabular-nums">{elapsed}</span>
          </div>
        </div>

        <ul className="divide-lavender divide-y py-1">
          {items.map((item) => {
            const done = checkedIds.includes(item.id);
            return (
              <li key={item.id} className="py-3">
                <button
                  type="button"
                  onClick={() => onToggleItem?.(item.id)}
                  className="flex w-full items-start gap-3 text-left"
                >
                  <span
                    className={cn(
                      "mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border text-[0.65rem] font-extrabold transition-colors",
                      done
                        ? "border-[#16A34A] bg-[#16A34A] text-white"
                        : "border-lavender bg-app text-transparent",
                    )}
                  >
                    ✓
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-heading text-xs font-extrabold tabular-nums">{item.qty}×</span>
                      <span className={cn("text-sm font-bold", done ? "text-secondary line-through" : "text-heading")}>
                        {item.name}
                      </span>
                    </div>
                    {item.note ? (
                      <p className="text-[#DC2626] mt-0.5 text-xs font-semibold">{item.note}</p>
                    ) : null}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-lavender mt-2 flex items-center justify-between gap-2 border-t pt-4">
        <span className="text-secondary text-xs font-medium">
          {checkedIds.length}/{items.length} prepped
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" className="rounded-full px-4" onClick={onHold}>
            {status === "hold" ? "Resume" : "Hold"}
          </Button>
          <Button variant="primary" size="sm" className="rounded-full px-4" onClick={onReady} disabled={status === "ready"}>
            {status === "ready" ? "Ready" : "Mark ready"}
          </Button>
        </div>
      </div>
    </article>
  );
}
