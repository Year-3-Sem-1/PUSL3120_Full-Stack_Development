import { useId } from "react";
import { cn } from "../../utils/cn.ts";

interface StockSwitchProps {
  checked: boolean;
  disabled?: boolean;
  label?: string;
  checkedText?: string;
  uncheckedText?: string;
  onChange: (checked: boolean) => void;
}

const supportsNativeSwitch =
  typeof HTMLInputElement !== "undefined" && "switch" in HTMLInputElement.prototype;

export function StockSwitch({
  checked,
  disabled = false,
  label,
  checkedText = "In Stock",
  uncheckedText = "Sold Out",
  onChange,
}: StockSwitchProps) {
  const inputId = useId();
  const statusText = checked ? checkedText : uncheckedText;
  const switchAttributes = supportsNativeSwitch
    ? ({ switch: "" } as Record<string, string>)
    : {};

  return (
    <label
      htmlFor={inputId}
      className={cn(
        "inline-flex items-center gap-2.5 select-none",
        disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer",
      )}
    >
      <input
        id={inputId}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-checked={checked}
        aria-label={label}
        onChange={(event) => onChange(event.target.checked)}
        className={cn("menu-switch", !supportsNativeSwitch && "menu-switch-fallback")}
        {...switchAttributes}
      />
      <span
        className={cn(
          "text-xs font-extrabold whitespace-nowrap",
          checked ? "text-heading" : "text-secondary",
        )}
      >
        {statusText}
      </span>
    </label>
  );
}
