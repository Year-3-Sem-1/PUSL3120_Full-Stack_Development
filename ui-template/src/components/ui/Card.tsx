import { useId, type ReactNode } from "react";
import { cn } from "../../utils/cn.ts";

export type CardTone = "surface" | "muted" | "lavender";

export interface CardProps {
  tone?: CardTone;
  className?: string;
  children: ReactNode;
}

const toneClasses: Record<CardTone, string> = {
  surface: "surface-card",
  muted: "surface-muted rounded-[1.25rem]",
  lavender: "surface-lavender rounded-[1.25rem]",
};

export function Card({ tone = "surface", className, children }: CardProps) {
  return <div className={cn(toneClasses[tone], "p-5 sm:p-6", className)}>{children}</div>;
}

export interface CardHeaderProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function CardHeader({ title, subtitle, icon, action, className }: CardHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {icon ? <span className="text-heading shrink-0">{icon}</span> : null}
        <div className="min-w-0">
          <h3 className="text-heading truncate text-base font-extrabold tracking-tight">{title}</h3>
          {subtitle ? <p className="text-secondary mt-0.5 text-xs">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export interface StatCardProps {
  label: string;
  value: string | number;
  trend: string;
  trendDirection?: "up" | "down";
  icon: ReactNode;
  sparkline?: number[];
  className?: string;
}

export function StatCard({
  label,
  value,
  trend,
  trendDirection = "up",
  icon,
  sparkline = [18, 28, 22, 36, 30, 44],
  className,
}: StatCardProps) {
  const gradientId = useId();

  // Build smooth SVG sparkline coordinates in a 90x34 viewBox
  const width = 90;
  const height = 34;
  const min = Math.min(...sparkline);
  const max = Math.max(...sparkline);
  const span = max - min || 1;
  const points = sparkline.map((v, i) => ({
    x: (i / Math.max(sparkline.length - 1, 1)) * width,
    y: height - ((v - min) / span) * (height - 8) - 4,
  }));

  const linePath = points
    .map((p, i) => {
      if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      const prev = points[i - 1];
      const cx = ((prev.x + p.x) / 2).toFixed(1);
      return `C ${cx} ${prev.y.toFixed(1)}, ${cx} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    })
    .join(" ");

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <div className={cn("surface-card flex items-end justify-between gap-3 p-5", className)}>
      <div className="flex items-center gap-3.5">
        <span className="bg-lavender-light text-heading flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
          {icon}
        </span>
        <div>
          <p className="text-secondary text-xs font-medium">{label}</p>
          <p className="text-heading mt-0.5 text-2xl font-extrabold tracking-tight tabular-nums">{value}</p>
          <p
            className={cn(
              "mt-1 text-xs font-bold tabular-nums",
              trendDirection === "up" ? "text-[#16A34A]" : "text-secondary",
            )}
          >
            {trendDirection === "up" ? "↑" : "↓"} {trend}
          </p>
        </div>
      </div>

      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0 overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F5A623" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#F5A623" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path d={linePath} fill="none" stroke="#F5A623" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );
}
