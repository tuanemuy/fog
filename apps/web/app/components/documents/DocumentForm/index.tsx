"use client";

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { writingFailure } from "@/components/auth/failure";
import { KnowledgeBody } from "@/components/knowledge/KnowledgeBody";
import { useRequiredText } from "@/components/knowledge/useRequiredText";
import { HeaderBar } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { TextField } from "@/components/ui/TextField";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { blankFieldMessage } from "@/presentation/errorDisplay";
import { BodyField } from "../BodyField";

export type DocumentDraft = Readonly<{ title: string; body: string }>;

/**
 * - `saved` — it is on the server and the screen is on its way out: nothing
 *   may submit it a second time, even when that way fails
 * - `held` — it was not written; the user has something to weigh first
 */
export type SubmitOutcome = "saved" | "held";

export type DocumentFormProps = Readonly<{
  /** The form's accessible name. */
  label: string;
  /**
   * The page's title, for a form that draws the header itself: on a narrow
   * screen キャンセル and the confirmation stand in it, within reach while the
   * keyboard is up, and the foot of the form has them on a wide one.
   */
  pageTitle?: string;
  topicName: string;
  initial?: DocumentDraft;
  submitLabel: string;
  pendingLabel: string;
  /** What did not happen, for the head of the page (「保存できませんでした。」). */
  whatFailed: string;
  /** Something to weigh before the next submit, at the head of the page. */
  notice?: ReactNode;
  /** Rejects when the draft was not saved; the form then keeps it. */
  onSubmit: (draft: DocumentDraft) => Promise<SubmitOutcome>;
  onCancel: () => void;
  /** The fields under the body. */
  children?: ReactNode;
}>;

/** P-09 in both modes: a title, a body, and what each mode adds under them. */
export function DocumentForm({
  label,
  pageTitle,
  topicName,
  initial,
  submitLabel,
  pendingLabel,
  whatFailed,
  notice = null,
  onSubmit,
  onCancel,
  children,
}: DocumentFormProps) {
  const title = useRequiredText(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [error, setError] = useState<ReactNode>(null);
  const [phase, setPhase] = useState<"idle" | "pending" | "saved">("idle");
  const [refusals, setRefusals] = useState(0);
  const locked = useRef(false);
  const pending = phase === "pending";

  const form = useFocusKept<HTMLFormElement>(pending);

  const submit = async () => {
    if (locked.current || title.missing) return;
    locked.current = true;
    setPhase("pending");
    setError(null);
    let outcome: SubmitOutcome = "held";
    try {
      outcome = await onSubmit({ title: title.value, body });
    } catch (failure) {
      setError(writingFailure(failure, whatFailed));
    }
    if (outcome === "held") setRefusals((count) => count + 1);
    locked.current = outcome === "saved";
    setPhase(outcome === "saved" ? "saved" : "idle");
  };

  // What the submit turned up stands at the head, which a long body has pushed
  // out of sight of the button at its foot.
  const head = useRef<HTMLDivElement>(null);
  const hasHead = error !== null || notice !== null;
  useEffect(() => {
    if (refusals > 0) head.current?.scrollIntoView?.({ block: "nearest" });
  }, [refusals]);

  const confirm = (variant: "primary" | "primary-pill") => (
    <Button
      variant={variant}
      type="submit"
      disabled={phase !== "idle" || title.missing}
      busy={pending}
    >
      {pending ? pendingLabel : submitLabel}
    </Button>
  );
  const drawsHeader = pageTitle !== undefined;
  return (
    <form
      ref={form}
      tabIndex={-1}
      noValidate
      aria-label={label}
      aria-busy={pending}
      className="flex flex-1 flex-col font-base outline-none"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void submit();
      }}
    >
      {drawsHeader ? (
        <HeaderBar>
          <span className="flex pl-sm lg:hidden">
            <Button variant="text-strong" disabled={pending} onClick={onCancel}>
              キャンセル
            </Button>
          </span>
          <h1 className="min-w-[0] text-body font-medium lg:text-display">
            {pageTitle}
          </h1>
          <span className="flex lg:hidden">{confirm("primary-pill")}</span>
        </HeaderBar>
      ) : null}
      <KnowledgeBody>
        <div className="flex flex-1 flex-col gap-lg">
          {hasHead ? (
            <div ref={head} className="flex flex-col gap-md">
              {notice}
              {error === null ? null : (
                <InlineAlert
                  retry={{ label: "再試行", onRetry: () => void submit() }}
                >
                  {error}
                </InlineAlert>
              )}
            </div>
          ) : null}
          <p className="text-meta font-regular text-muted wrap-anywhere">
            保存先　{topicName}
          </p>
          <div className="-mt-2xs mb-2xs w-full lg:mt-[0] lg:max-w-auth">
            <TextField
              label="タイトル"
              name="title"
              autoComplete="off"
              value={title.value}
              onChange={(event) => title.change(event.target.value)}
              onKeyDown={title.onKeyDown}
              readOnly={pending}
              error={title.refused ? blankFieldMessage("documentTitle") : null}
            />
          </div>
          <BodyField
            value={body}
            onChange={(next) => {
              setBody(next);
              title.ask();
            }}
            readOnly={pending}
          />
          {children}
          <div
            className={`mt-auto grid-cols-2 gap-md pt-sm lg:pb-sm ${drawsHeader ? "hidden lg:grid" : "grid"}`}
          >
            <Button variant="secondary" disabled={pending} onClick={onCancel}>
              キャンセル
            </Button>
            {confirm("primary")}
          </div>
        </div>
      </KnowledgeBody>
    </form>
  );
}
