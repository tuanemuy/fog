"use client";

import { type ComponentPropsWithRef, useState } from "react";
import { FormGroup, type FormGroupProps } from "@/components/ui/FormGroup";
import { IconButton } from "@/components/ui/IconButton";
import { TEXT_INPUT_CLASS } from "@/components/ui/TextField/styles";

export type PasswordFieldProps = Readonly<{
  name: string;
  /** `off` for a secret that a password manager has no business with. */
  autoComplete: "current-password" | "new-password" | "off";
  /** What the eye shows and hides. */
  secretName?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  minLength?: number;
  maxLength?: number;
  value?: string;
  onChange?: ComponentPropsWithRef<"input">["onChange"];
}> &
  Omit<FormGroupProps, "children">;

/** A password with the eye that shows what was typed; hidden again on demand. */
export function PasswordField({
  label,
  hideLabel,
  helper,
  error,
  secretName = "パスワード",
  ...rest
}: PasswordFieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <FormGroup
      label={label}
      hideLabel={hideLabel}
      helper={helper}
      error={error}
    >
      {(control) => (
        <div className="relative">
          <input
            {...rest}
            {...control}
            spellCheck={false}
            type={shown ? "text" : "password"}
            className={`${TEXT_INPUT_CLASS} pr-3xl`}
          />
          <div className="absolute inset-y-[0] right-md flex items-center">
            <IconButton
              icon={shown ? "eye-off" : "eye"}
              label={shown ? `${secretName}を隠す` : `${secretName}を表示`}
              placement="field"
              aria-pressed={shown}
              onClick={() => setShown(!shown)}
            />
          </div>
        </div>
      )}
    </FormGroup>
  );
}
