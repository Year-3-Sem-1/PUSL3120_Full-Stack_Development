import type { ReactNode } from "react";
import { cn } from "../../utils/cn.ts";

export interface NavItemConfig {
  id: string;
  code: string;
  label: string;
  caption?: string;
}

export interface SidebarNavProps {
  items: NavItemConfig[];
  activeId: string;
  onSelect: (id: string) => void;
  className?: string;
}

export function SidebarNav({ items, activeId, onSelect, className }: SidebarNavProps) {
  return (
    <nav className={cn("space-y-1.5", className)} aria-label="Section navigation">
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={cn("nav-item w-full text-left", isActive && "nav-item-active")}
          >
            <span className="nav-code">{item.code}</span>
            <span className="min-w-0">
              <span className={cn("block text-sm font-extrabold", isActive ? "text-inverse" : "text-heading")}>
                {item.label}
              </span>
              {item.caption ? (
                <span className={cn("nav-caption block", isActive && "text-inverse-75")}>{item.caption}</span>
              ) : null}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

export interface TabOption {
  id: string;
  label: string;
  count?: number;
}

export interface TabsProps {
  options: TabOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}

export function Tabs({ options, value, onChange, className }: TabsProps) {
  return (
    <div
      role="tablist"
      className={cn(
        "border-lavender bg-app inline-flex flex-wrap gap-1 rounded-2xl border p-1",
        className,
      )}
    >
      {options.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors",
              active ? "bg-primary text-inverse" : "text-secondary hover:bg-lavender-light hover:text-heading",
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined ? (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[0.65rem] font-extrabold",
                  active ? "bg-inverse-12 text-inverse" : "bg-lavender-light text-heading",
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export interface TopbarProps {
  breadcrumb: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  className?: string;
}

export function Topbar({ breadcrumb, title, subtitle, right, className }: TopbarProps) {
  return (
    <header className={cn("topbar border-lavender border-b px-4 py-4 sm:px-6 lg:px-10", className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-secondary truncate text-[0.62rem] font-extrabold uppercase tracking-[0.2em]">
            {breadcrumb}
          </p>
          <h1 className="text-heading mt-1 truncate text-xl font-extrabold tracking-tight sm:text-2xl">{title}</h1>
          {subtitle ? <p className="text-secondary mt-1 text-xs leading-5">{subtitle}</p> : null}
        </div>
        {right ? <div className="flex shrink-0 items-center gap-3">{right}</div> : null}
      </div>
    </header>
  );
}
