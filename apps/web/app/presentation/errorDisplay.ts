import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { IdentityErrorCode } from "@repo/core/domain/identity/errorCode";
import { KnowledgeErrorCode } from "@repo/core/domain/knowledge/errorCode";
import { MemoErrorCode } from "@repo/core/domain/memo/errorCode";
import {
  asSerializedError,
  extractSerializedError,
  type SerializedError,
} from "@/presentation/errorResponse";

function renderConflictMessage(code: string | null): string {
  switch (code) {
    case "EMAIL_ALREADY_REGISTERED":
      return "このメールアドレスは登録済みです";
    // Also refused when it is the user's own account that holds it.
    case "SSO_IDENTITY_ALREADY_REGISTERED":
      return "この外部アカウントは既に使われています";
    case "OPTIMISTIC_LOCK_FAILURE":
      return "他の操作と競合しました。もう一度お試しください";
    case "UNIQUE_VIOLATION":
      return "すでに登録されています";
    case "FOREIGN_KEY_VIOLATION":
      return "依存関係があるため操作できません";
    default:
      return "他の操作と競合しました。もう一度お試しください";
  }
}

export type BlankField = "topicName" | "documentTitle" | "conversationTitle";

/**
 * The wording for a required field left blank. A form shows it before
 * posting (the blank submit never reaches the server) and the business
 * table below shows the same one when the server's value object refuses a
 * blank, so the two paths cannot word it differently.
 */
export function blankFieldMessage(field: BlankField): string {
  switch (field) {
    case "topicName":
      return "名前を入力してください";
    case "documentTitle":
      return "タイトルを入力してください";
    case "conversationTitle":
      return "会話の名前を入力してください。";
  }
}

// `business` and `validation` both carry the message the layer that threw
// wrote in English. Codes we have a user-facing wording for are translated
// here; everything else keeps falling through to that message, so adding a
// new error does not silently produce a blank UI.
//
// Every bound quoted below is a literal, including the document body's, so
// that one wording does not read differently from the others sitting next
// to it. What keeps them honest is on the test side: `errorDisplay.test.ts`
// builds the expected wording from the domain's constant, so the two turn
// red when they drift. That pin exists for `DocumentBody` alone.
function renderBusinessMessage(code: string | null): string | null {
  switch (code) {
    case IdentityErrorCode.PasswordTooWeak:
      return "8文字以上で入力してください";
    case IdentityErrorCode.InvalidEmail:
      return "有効なメールアドレスを入力してください";
    case IdentityErrorCode.LastCredentialRemoval:
    case IdentityErrorCode.LoginMethodRequired:
      return "ほかにログイン方法がないため、連携を解除できません。";
    case IdentityErrorCode.PasswordNotSupported:
      return "このアカウントにはパスワードが設定されていません";
    case IdentityErrorCode.UnsupportedSsoProvider:
      return "対応していない外部アカウントです";
    case IdentityErrorCode.InvalidClientName:
      return "クライアント名が正しくありません";
    case MemoErrorCode.BodyTooLong:
      return "メモは10,000文字以内で入力してください";
    case MemoErrorCode.EmptyBody:
      return "メモを入力してください";
    case KnowledgeErrorCode.EmptyTopicName:
      return blankFieldMessage("topicName");
    case KnowledgeErrorCode.TopicNameMultiline:
      return "トピック名に改行は使えません";
    case KnowledgeErrorCode.TopicNameTooLong:
      return "トピック名は100文字以内で入力してください";
    case KnowledgeErrorCode.EmptyTopicDescription:
      return "説明文を入力してください";
    case KnowledgeErrorCode.TopicDescriptionTooLong:
      return "説明文は500文字以内で入力してください";
    case KnowledgeErrorCode.EmptyDocumentTitle:
      return blankFieldMessage("documentTitle");
    case KnowledgeErrorCode.DocumentTitleMultiline:
      return "タイトルに改行は使えません";
    case KnowledgeErrorCode.DocumentTitleTooLong:
      return "タイトルは200文字以内で入力してください";
    case KnowledgeErrorCode.DocumentBodyTooLong:
      return "本文は400,000文字以内で入力してください";
    case KnowledgeErrorCode.EmptyChangeReason:
      return "変更理由を入力してください";
    case KnowledgeErrorCode.ChangeReasonMultiline:
      return "変更理由に改行は使えません";
    case KnowledgeErrorCode.ChangeReasonTooLong:
      return "変更理由は200文字以内で入力してください";
    // The patch codes reach an AI client as JSON, never a screen; the
    // wording is here so the table stays whole.
    case KnowledgeErrorCode.EmptyPatch:
      return "パッチを指定してください";
    case KnowledgeErrorCode.EmptyPatchOldText:
      return "パッチの置換元を指定してください";
    case KnowledgeErrorCode.PatchTargetNotFound:
      return "パッチの置換元が本文に見つかりません";
    case KnowledgeErrorCode.PatchTargetAmbiguous:
      return "パッチの置換元が本文に複数あります";
    case BotErrorCode.EmptyConversationTitle:
      return blankFieldMessage("conversationTitle");
    case BotErrorCode.ConversationTitleMultiline:
      return "会話の名前に改行は使えません";
    case BotErrorCode.ConversationTitleTooLong:
      return "会話の名前は100文字以内で入力してください";
    case BotErrorCode.EmptyUserMessage:
      return "メッセージを入力してください";
    case BotErrorCode.UserMessageTooLong:
      return "メッセージは20,000文字以内で入力してください";
    case BotErrorCode.RejectionReasonTooLong:
      return "理由は500文字以内で入力してください";
    case BotErrorCode.EmptySystemPrompt:
      return "システムプロンプトを入力してください";
    case BotErrorCode.SystemPromptTooLong:
      return "システムプロンプトは20,000文字以内で入力してください";
    case BotErrorCode.AssistantMessageTooLong:
      return "返事が長すぎて、会話に記録できませんでした。";
    case BotErrorCode.TooManyToolCalls:
      return "一度に実行できる操作の数を超えたため、返事を会話に記録できませんでした。";
    case BotErrorCode.ToolCallInputTooLarge:
      return "操作の内容が大きすぎて、返事を会話に記録できませんでした。";
    case BotErrorCode.EmptyDigest:
    case BotErrorCode.DigestTooLong:
      return "会話を要約できませんでした。";
    // The conversation moved on in another tab.
    case BotErrorCode.UnexpectedUserMessage:
    case BotErrorCode.UnexpectedAssistantMessage:
    case BotErrorCode.PendingToolCalls:
    case BotErrorCode.DigestRangeOutOfBounds:
    case BotErrorCode.DigestCoversOpenToolCalls:
      return renderConflictMessage(code);
    default:
      return null;
  }
}

function renderValidationMessage(code: string | null): string | null {
  switch (code) {
    case "INVALID_CREDENTIALS":
      return "メールアドレスまたはパスワードが正しくありません";
    case "RESET_TOKEN_INVALID":
      return "リンクが無効か期限切れです";
    case "CURRENT_PASSWORD_MISMATCH":
      return "現在のパスワードが正しくありません";
    case "TOO_MANY_ATTEMPTS":
      return "試行回数を制限しています。しばらく待ってから、もう一度お試しください。";
    case "AUTHORIZATION_REQUEST_INVALID":
      return "認可リクエストが正しくありません。クライアントアプリからやり直してください";
    default:
      return null;
  }
}

// Field keys come from the transport schemas and are internal names. A key
// with no entry here is dropped rather than shown raw.
const FIELD_LABELS: Readonly<Record<string, string>> = {
  email: "メールアドレス",
  password: "パスワード",
  currentPassword: "現在のパスワード",
  newPassword: "新しいパスワード",
  token: "リンク",
};

// The `""` key is `validateInput`'s flatten of an issue with an empty
// `issue.path` — a top-level type mismatch (`null` POSTed in place of the
// object). No schema wrote wording for it, so its message is zod's raw
// English default; substitute this instead of rendering it.
const FORM_LEVEL_MESSAGE = "入力内容が正しくありません";

function formatFieldErrors(
  fieldErrors: Readonly<Record<string, readonly string[]>>,
): string | null {
  const parts: string[] = [];
  for (const [field, messages] of Object.entries(fieldErrors)) {
    const first = messages[0];
    if (first === undefined) continue;
    if (field === "") {
      parts.push(FORM_LEVEL_MESSAGE);
      continue;
    }
    const label = FIELD_LABELS[field];
    parts.push(label === undefined ? first : `${label}: ${first}`);
  }
  return parts.length > 0 ? parts.join(" / ") : null;
}

// A system error is one fixed wording, except for the codes the transport
// lets through by name (`errorBody.ts` PUBLIC_SYSTEM_CODES): those describe
// a state of the user's own data, and the user is the one who can act.
function renderSystemMessage(code: string | null): string {
  switch (code) {
    case "EXPORT_TOO_LARGE":
      return "データ量が上限を超えているためエクスポートできません。サポートに連絡してください";
    default:
      return "システムエラーが発生しました";
  }
}

export function renderErrorMessage(error: SerializedError): string {
  switch (error.kind) {
    case "business":
      return renderBusinessMessage(error.code) ?? error.message;
    case "notFound":
      return "対象が見つかりません";
    case "conflict":
      return renderConflictMessage(error.code);
    case "unauthorized":
      return "認証が必要です";
    case "forbidden":
      return error.code === BotErrorCode.BotNotEnabled
        ? "bot は無効です"
        : "権限がありません";
    case "validation": {
      if (error.fieldErrors !== undefined) {
        const formatted = formatFieldErrors(error.fieldErrors);
        if (formatted !== null) return formatted;
      }
      return renderValidationMessage(error.code) ?? error.message;
    }
    case "system":
      return renderSystemMessage(error.code);
    case "unknown":
      return "エラーが発生しました";
  }
}

/**
 * What a display entry point renders, from anything a UI holds.
 *
 * **Not every such value is a thrown one.** A form that keeps its failure
 * in state stores the payload its `catch` already extracted and renders it
 * on later passes; `extractSerializedError` reads a *thrown value*, so a
 * payload handed back to it matches neither stage and lands on `unknown` —
 * the whole `kind` table collapses to one wording. Recognising a payload
 * that is already well-formed is what makes rendering idempotent.
 *
 * Display-only, and deliberately so: the stage decides wording alone.
 * Status, redaction and the server-side log are settled at the transport
 * boundary before any payload can reach a screen, so this widens nothing
 * `extractSerializedError`'s invariant holds shut.
 */
export function toDisplayError(error: unknown): SerializedError {
  return asSerializedError(error) ?? extractSerializedError(error);
}

/**
 * The sentence for a failed operation: the reason, when it is one the user
 * can act on (a rejected value, a lost session, a target that is gone), and
 * otherwise only what did not happen (「保存できませんでした。」).
 */
export function displayFailure(error: unknown, whatFailed: string): string {
  const serialized = toDisplayError(error);
  switch (serialized.kind) {
    case "system":
      return serialized.code === "EXPORT_TOO_LARGE"
        ? renderErrorMessage(serialized)
        : whatFailed;
    case "conflict":
      return serialized.code === "OPTIMISTIC_LOCK_FAILURE"
        ? whatFailed
        : renderErrorMessage(serialized);
    case "unknown":
      return whatFailed;
    default:
      return renderErrorMessage(serialized);
  }
}

/** The OCC signal a screen answers by reloading and asking for a retry. */
export function isOptimisticLockFailure(error: unknown): boolean {
  const serialized = toDisplayError(error);
  return (
    serialized.kind === "conflict" &&
    serialized.code === "OPTIMISTIC_LOCK_FAILURE"
  );
}

/**
 * The router's `defaultOnCatch`: logs a failure a route's error boundary
 * caught. The error itself goes to the console under `vite dev` only; a
 * production build logs that one happened. The page shows none of it
 * (`RouteError`'s sentence is fixed).
 */
export function reportRouteError(error: unknown): void {
  if (import.meta.env.DEV) {
    console.error("Route error:", error);
  } else {
    console.error("Route error");
  }
}
