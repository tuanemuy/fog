"use client";

import { type ReactNode, useId } from "react";
import { FieldError } from "@/components/ui/FieldError";

/** What a control inside a `FormGroup` spreads onto itself. */
export type FieldControlProps = Readonly<{
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}>;

export type FormGroupProps = Readonly<{
  /** The visible label — or, with `hideLabel`, the accessible name only. */
  label: string;
  /** For a field whose purpose shows without it (a placeholder-led inline form). */
  hideLabel?: boolean | undefined;
  /** The requirement shown under the label (「8文字以上」). */
  helper?: string | undefined;
  /** The field's own failure; it turns the control invalid and describes it. */
  error?: string | null | undefined;
  /** The lighter label and the wider gap of a form in a sheet. */
  inSheet?: boolean | undefined;
  children: (control: FieldControlProps) => ReactNode;
}>;

const LABEL_CLASS = "font-base text-body text-ink";
// Drawn inside a `Card`, the sheet's label is a step larger.
const SHEET_LABEL_CLASS = "font-medium in-data-card:text-label";
const HELPER_CLASS = "font-base text-meta font-regular text-muted";

/**
 * One field of a form: label, the requirement under it, the control, and the
 * field's error under the control. The group owns the ids, so the wiring cannot
 * be half done: the control is drawn by `children`, which receives the `id` the
 * label points at and the `aria-describedby` / `aria-invalid` that name the
 * error and the helper. `TextField` is this group around a text input; anything
 * else (a password with its eye, a body with its toolbar) goes in here.
 */
export function FormGroup({
  label,
  hideLabel = false,
  helper,
  error,
  inSheet = false,
  children,
}: FormGroupProps) {
  const id = useId();
  const helperId = `${id}-helper`;
  const errorId = `${id}-error`;
  const hasHelper = helper !== undefined && helper !== "";
  const hasError = error !== undefined && error !== null && error !== "";
  const describedBy =
    [hasError ? errorId : null, hasHelper ? helperId : null]
      .filter((part) => part !== null)
      .join(" ") || undefined;
  const helperText = hasHelper ? (
    <p id={helperId} className={HELPER_CLASS}>
      {helper}
    </p>
  ) : null;
  return (
    <div className={`flex flex-col ${inSheet ? "gap-md" : "gap-sm"}`}>
      {hideLabel ? (
        <>
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          {helperText}
        </>
      ) : (
        <div className="flex flex-col items-start gap-xs">
          <label
            htmlFor={id}
            className={`${LABEL_CLASS} ${inSheet ? SHEET_LABEL_CLASS : "font-semibold tracking-latin"}`}
          >
            {label}
          </label>
          {helperText}
        </div>
      )}
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": hasError ? true : undefined,
      })}
      {hasError ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}
