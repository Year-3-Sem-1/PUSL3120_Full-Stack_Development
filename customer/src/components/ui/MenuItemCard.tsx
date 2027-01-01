import type { ReactNode } from "react";
import { cn } from "../../utils/cn.ts";
import { formatPrice } from "../../utils/format.ts";
import { Badge } from "./Badge.tsx";

export interface MenuItemCardProps {
  title: string;
  description: string;
  price: number;
  category: string;
  dietary?: string;
  imageUrl?: string;
  action?: ReactNode;
  className?: string;
}

export function ImagePlaceholder({ label, className }: { label: string; className?: string }) {
  return (
    <div
      className={cn(
        "bg-lavender-light text-secondary flex h-full w-full flex-col items-center justify-center gap-1.5 px-4 text-center",
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-7 w-7 opacity-60"
        aria-hidden="true"
      >
        <rect width="18" height="18" x="3" y="3" rx="3" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </svg>
      <span className="text-[0.62rem] font-bold uppercase tracking-[0.16em] opacity-75">{label}</span>
    </div>
  );
}

export function MenuItemCard({
  title,
  description,
  price,
  category,
  dietary,
  imageUrl,
  action,
  className,
}: MenuItemCardProps) {
  return (
    <article
      className={cn(
        "surface-card shadow-soft hover:shadow-lift flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5",
        className,
      )}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden">
        {imageUrl ? (
          <img src={imageUrl} alt={title} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <ImagePlaceholder label={`${category} photo`} />
        )}
        {dietary ? (
          <div className="absolute top-3 left-3">
            <Badge variant="dark">{dietary}</Badge>
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-heading text-base font-extrabold leading-snug tracking-tight">{title}</h3>
        <p className="text-secondary mt-1.5 flex-1 text-sm leading-6">{description}</p>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-heading text-base font-extrabold tabular-nums">{formatPrice(price)}</span>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </div>
    </article>
  );
}
