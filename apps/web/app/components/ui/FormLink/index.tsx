"use client";

import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithRef } from "react";

type FormAnchorProps = Omit<ComponentPropsWithRef<"a">, "className" | "style">;

// The router merges `className` / `style` into what it hands the anchor; both
// are written after the spread so that nothing but this look reaches it.
function FormAnchor(props: FormAnchorProps) {
  return (
    <a
      {...props}
      className="rounded-sm font-medium no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      style={undefined}
    />
  );
}

/**
 * A text link beside or inside a form: the entries under an auth screen's
 * form (アカウント登録, パスワードをお忘れですか？), the one link inside an
 * error that resolves it (ログイン), and the way to a reset beside the
 * password change. It takes the size and the colour of
 * the line it sits in.
 */
export const FormLink = createLink(FormAnchor);
