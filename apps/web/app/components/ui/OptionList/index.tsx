"use client";

import { type ReactNode, useId } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";

export type Option<T extends string> = Readonly<{
  value: T;
  label: ReactNode;
  icon: IconName;
}>;

export type OptionListProps<T extends string> = Readonly<{
  /** The group's accessible name: what is being chosen. */
  label: string;
  options: readonly Option<T>[];
  /** `null`, or a value no option carries, leaves nothing chosen. */
  value: T | null;
  onChange: (value: T) => void;
  /** Draws a check in place of the chosen option's own icon. */
  checked?: boolean;
  disabled?: boolean;
}>;

/** One choice of a few in a sheet, as a column of icon rows (radios). */
export function OptionList<T extends string>({
  label,
  options,
  value,
  onChange,
  checked = false,
  disabled = false,
}: OptionListProps<T>) {
  const name = useId();
  return (
    <fieldset
      disabled={disabled}
      className="flex min-w-[0] flex-col gap-md font-base"
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <label
            key={option.value}
            className={`relative flex min-h-option items-center gap-lg rounded-md px-md py-sm text-body font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus ${disabled ? "" : "cursor-pointer"} ${chosen ? "bg-canvas" : "hover:bg-hover"}`}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={chosen}
              onChange={() => onChange(option.value)}
            />
            <Icon name={chosen && checked ? "check" : option.icon} size="lg" />
            <span className="min-w-[0] wrap-anywhere">{option.label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
