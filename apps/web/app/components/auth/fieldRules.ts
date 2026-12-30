import {
  Email,
  PLAIN_PASSWORD_MAX_CODE_POINTS,
  PLAIN_PASSWORD_MIN_CODE_POINTS,
  PlainPassword,
} from "@repo/core/domain/identity/valueObject";

export const EMAIL_REQUIRED_MESSAGE = "メールアドレスを入力してください";
export const EMAIL_FORMAT_MESSAGE = "メールアドレスの形式を確認してください";
export const PASSWORD_REQUIRED_MESSAGE = "パスワードを入力してください";
export const PASSWORD_TOO_SHORT_MESSAGE = `${PLAIN_PASSWORD_MIN_CODE_POINTS}文字以上で入力してください`;
export const PASSWORD_TOO_LONG_MESSAGE = `${PLAIN_PASSWORD_MAX_CODE_POINTS}文字以内で入力してください`;

function refuses(create: () => unknown): boolean {
  try {
    create();
    return false;
  } catch {
    return true;
  }
}

/** Why an address cannot be registered; `null` when it can. */
export function emailRefusal(raw: string): string | null {
  if (raw.trim() === "") return EMAIL_REQUIRED_MESSAGE;
  return refuses(() => Email.create(raw)) ? EMAIL_FORMAT_MESSAGE : null;
}

/** Why a password cannot be set; `null` when it can. */
export function passwordRefusal(raw: string): string | null {
  if (raw === "") return PASSWORD_REQUIRED_MESSAGE;
  if (!refuses(() => PlainPassword.create(raw))) return null;
  // Longer than the minimum and still refused: the other bound.
  return raw.length > PLAIN_PASSWORD_MAX_CODE_POINTS
    ? PASSWORD_TOO_LONG_MESSAGE
    : PASSWORD_TOO_SHORT_MESSAGE;
}
