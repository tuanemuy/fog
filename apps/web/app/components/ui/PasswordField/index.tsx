"use client";

import { type ComponentPropsWithRef, useState } from "react";
import { FormGroup, type FormGroupProps } from "@/components/ui/FormGroup";
import { IconButton } from "@/components/ui/IconButton";
import { TEXT_INPUT_CLASS } from "@/components/ui/TextField/styles";

export type PasswordFieldProps = Readonly<{
  name: string;
  autoComplete: "current-password" | "new-password";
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
            type={shown ? "text" : "password"}
            className={`${TEXT_INPUT_CLASS} pr-3xl`}
          />
          <div className="absolute inset-y-[0] right-md flex items-center">
            <IconButton
              icon={shown ? "eye-off" : "eye"}
              label={shown ? "パスワードを隠す" : "パスワードを表示"}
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
