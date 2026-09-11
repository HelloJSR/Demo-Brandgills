"use client";

import { Icon } from "@/components/icons/Icon";

export function ThemeCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label className="theme-checkbox">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="theme-checkbox-box">
        <Icon name="check" size={10} />
      </span>
      {label}
    </label>
  );
}
