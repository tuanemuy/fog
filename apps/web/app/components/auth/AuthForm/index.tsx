"use client";

import { useServerFn } from "@tanstack/react-start";
import { useActionState, useId, useState } from "react";
import { AuthTitle } from "@/components/layout/AuthFrame";
import { Button } from "@/components/ui/Button";
import { FormLink } from "@/components/ui/FormLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PasswordField } from "@/components/ui/PasswordField";
import { TextField } from "@/components/ui/TextField";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure } from "@/presentation/errorDisplay";
import {
  extractSerializedError,
  type SerializedError,
} from "@/presentation/errorResponse";
import {
  DEFAULT_REDIRECT_PATH,
  withAccountCreated,
} from "@/presentation/redirectSearch";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { loginFn, registerFn } from "../actions";
import {
  EMAIL_FORMAT_MESSAGE,
  emailRefusal,
  PASSWORD_TOO_SHORT_MESSAGE,
  passwordRefusal,
} from "../fieldRules";
import { renderSsoError, SsoButtons } from "../SsoButtons";
import { isSessionStartedResult, type SsoErrorCode } from "../schema";
import { useLeaving } from "../useLeaving";

export const CREDENTIALS_MESSAGE =
  "メールアドレスまたはパスワードが正しくありません。";
export const CONNECTION_MESSAGE =
  "接続できませんでした。もう一度お試しください。";

/** The page an AI client's connection is approved on (P-14). */
const AUTHORIZE_PATH = "/ai-clients/authorize";

type Field = "email" | "password";

export type AuthFormState = Readonly<{
  fieldErrors: Partial<Record<Field, string>>;
  formError: string | null;
  duplicate: boolean;
}>;

const INITIAL_STATE: AuthFormState = {
  fieldErrors: {},
  formError: null,
  duplicate: false,
};

/**
 * Which field a failure belongs to. Only the registration form attributes
 * errors to fields: the login form deliberately shows one message for every
 * failure (S-AC-03).
 */
export function classifyAuthError(
  serialized: SerializedError,
  mode: "login" | "signup",
): AuthFormState {
  if (mode === "signup") {
    if (serialized.kind === "business") {
      if (serialized.code === "INVALID_EMAIL") {
        return {
          ...INITIAL_STATE,
          fieldErrors: { email: EMAIL_FORMAT_MESSAGE },
        };
      }
      if (serialized.code === "PASSWORD_TOO_WEAK") {
        return {
          ...INITIAL_STATE,
          fieldErrors: { password: PASSWORD_TOO_SHORT_MESSAGE },
        };
      }
    }
    if (
      serialized.kind === "conflict" &&
      serialized.code === "EMAIL_ALREADY_REGISTERED"
    ) {
      return {
        ...INITIAL_STATE,
        formError: "このメールアドレスは既に登録されています。",
        duplicate: true,
      };
    }
  }
  if (
    serialized.kind === "validation" &&
    serialized.code === "INVALID_CREDENTIALS"
  ) {
    return { ...INITIAL_STATE, formError: CREDENTIALS_MESSAGE };
  }
  return {
    ...INITIAL_STATE,
    formError: displayFailure(serialized, CONNECTION_MESSAGE),
  };
}

/** What a registration can refuse before it is sent, both fields at once. */
function refusedFields(
  email: string,
  password: string,
): AuthFormState["fieldErrors"] | null {
  const emailError = emailRefusal(email);
  const passwordError = passwordRefusal(password);
  if (emailError === null && passwordError === null) return null;
  return {
    ...(emailError === null ? {} : { email: emailError }),
    ...(passwordError === null ? {} : { password: passwordError }),
  };
}

/**
 * P-01 / P-02: the title, the form with its failure at the head, the SSO
 * providers under 「または」, and the way to the other of the two.
 */
export function AuthForm({
  mode,
  redirectTo,
  ssoError,
  ssoProviders,
}: {
  mode: "login" | "signup";
  redirectTo: string | undefined;
  ssoError?: SsoErrorCode | undefined;
  ssoProviders: readonly string[];
}) {
  const signup = mode === "signup";
  const login = useServerFn(loginFn);
  const register = useServerFn(registerFn);
  const id = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const target = redirectTo ?? DEFAULT_REDIRECT_PATH;
  const [leaving, leave] = useLeaving();
  const [state, action, sending] = useActionState<AuthFormState, FormData>(
    async () => {
      const refused = signup ? refusedFields(email, password) : null;
      if (refused !== null) return { ...INITIAL_STATE, fieldErrors: refused };
      try {
        readServerFnResult(
          await (signup ? register : login)({ data: { email, password } }),
          isSessionStartedResult,
          signup ? "registerFn" : "loginFn",
        );
      } catch (failure) {
        try {
          return classifyAuthError(extractSerializedError(failure), mode);
        } catch {
          return { ...INITIAL_STATE, formError: CONNECTION_MESSAGE };
        }
      }
      // A full navigation, not a router transition: the session cookie now
      // exists and every cached route context has to be rebuilt from it.
      leave(signup ? withAccountCreated(target) : target);
      return INITIAL_STATE;
    },
    INITIAL_STATE,
  );
  const pending = sending || leaving;
  const form = useFocusKept<HTMLFormElement>(pending);
  const redirectSearch = redirectTo ? { redirect: redirectTo } : {};
  // One box at the head of the form: this attempt's failure, or else the
  // failed SSO round trip that brought the page here.
  const failure: Readonly<{ message: string; login: boolean }> | null =
    state.formError !== null
      ? { message: state.formError, login: state.duplicate }
      : ssoError !== undefined
        ? {
            message: renderSsoError(ssoError),
            login:
              signup &&
              (ssoError === "email_registered" || ssoError === "already_used"),
          }
        : null;
  // Login makes room for its failure; signup only closes up to its button.
  // Both hold while the next attempt runs, so that nothing moves twice.
  const dense = !signup && failure !== null;
  const lead = signup
    ? "ひとことから、始めましょう。"
    : target.startsWith(AUTHORIZE_PATH)
      ? "ログイン後に接続の許可を確認します。"
      : "おかえりなさい。続きを書きましょう。";
  return (
    <section aria-labelledby={`${id}-title`} className="lg:h-auth-form">
      <AuthTitle id={`${id}-title`} lead={lead} dense={dense}>
        {signup ? "アカウント登録" : "ログイン"}
      </AuthTitle>
      <form
        ref={form}
        tabIndex={-1}
        className={`flex flex-col outline-none lg:mt-xl lg:gap-xl lg:pt-lg ${dense ? "mt-md gap-lg pt-md" : "mt-xl gap-xl pt-2xl"}`}
        action={action}
        aria-busy={pending}
        noValidate={signup}
      >
        {failure === null || pending ? null : (
          <InlineAlert
            action={
              failure.login ? (
                <FormLink to="/login" search={redirectSearch}>
                  ログイン
                </FormLink>
              ) : undefined
            }
          >
            {failure.message}
          </InlineAlert>
        )}
        <div
          className={`flex flex-col pb-xs lg:gap-2xl ${dense ? "gap-xl" : "gap-2xl"}`}
        >
          <TextField
            label="メールアドレス"
            name="email"
            type="email"
            autoComplete="email"
            {...(signup ? {} : { maxLength: 320 })}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            readOnly={pending}
            error={state.fieldErrors.email}
          />
          <PasswordField
            label={signup ? "パスワード（8文字以上）" : "パスワード"}
            name="password"
            autoComplete={signup ? "new-password" : "current-password"}
            {...(signup ? {} : { maxLength: 128 })}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            readOnly={pending}
            error={state.fieldErrors.password}
          />
        </div>
        {signup ? null : (
          <p className="text-right text-control text-muted">
            <FormLink to="/password-reset">パスワードをお忘れですか？</FormLink>
          </p>
        )}
        <div
          className={`flex flex-col ${failure === null ? "pt-md" : dense ? "max-lg:pt-md" : ""}`}
        >
          <Button
            variant="primary"
            type="submit"
            disabled={pending}
            busy={pending}
          >
            {pending
              ? signup
                ? "登録中…"
                : "ログイン中…"
              : signup
                ? "登録する"
                : "ログイン"}
          </Button>
        </div>
      </form>
      <SsoButtons
        mode={mode}
        redirectTo={redirectTo}
        providers={ssoProviders}
        dense={dense}
      />
      <p
        className={`pt-sm text-center text-control lg:mt-xl ${dense ? "mt-lg" : "mt-xl"}`}
      >
        {signup ? (
          <FormLink to="/login" search={redirectSearch}>
            登録済みの方はログイン
          </FormLink>
        ) : (
          <FormLink to="/signup" search={redirectSearch}>
            アカウントを作成
          </FormLink>
        )}
      </p>
    </section>
  );
}
