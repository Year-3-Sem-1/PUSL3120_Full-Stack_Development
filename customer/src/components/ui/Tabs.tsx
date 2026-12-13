import { cn } from "../../utils/cn.ts";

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
              "inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors",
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
