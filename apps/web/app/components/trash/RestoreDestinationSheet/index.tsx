"use client";

import type { TopicListView } from "@repo/core/application/knowledge/view";
import { TOPIC_NAME_MAX_CODE_POINTS } from "@repo/core/domain/knowledge/valueObject";
import { useServerFn } from "@tanstack/react-start";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { writingFailure } from "@/components/auth/failure";
import { topicLabel } from "@/components/search/TopicFilterSheet";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormGroup } from "@/components/ui/FormGroup";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { OptionList } from "@/components/ui/OptionList";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { useFocusKept } from "@/components/ui/useFocusKept";
import {
  blankFieldMessage,
  displayFailure,
  toDisplayError,
} from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { loadRestoreDestinationsFn } from "../actions";
import { isTopicList } from "../schema";

export type RestoreDestination =
  | Readonly<{ kind: "existing"; topicId: string }>
  | Readonly<{ kind: "new"; name: string; description: null }>;

export type RestoreDestinationSheetProps = Readonly<{
  /** Rejects when the document was not restored; the sheet keeps the choice. */
  onRestore: (destination: RestoreDestination) => Promise<void>;
  onClose: () => void;
}>;

/** Why the document stayed in the trash; asking again helps unless the choice was at fault. */
type Refusal = Readonly<{ message: ReactNode; retryable: boolean }>;

/** The value of 「トピックを作成」; every other one is a topic id. */
const NEW_TOPIC = "";

const TITLE = "復元先のトピック";
const WHAT_FAILED = "復元できませんでした。";

/** Why the name is not a topic's, before it is posted; the server judges it again. */
function nameProblem(name: string): string | null {
  if (name === "") return blankFieldMessage("topicName");
  return [...name].length > TOPIC_NAME_MAX_CODE_POINTS
    ? `トピック名は${TOPIC_NAME_MAX_CODE_POINTS}文字以内で入力してください`
    : null;
}

/**
 * Where a document whose topic is gone for good goes: a topic that is not in
 * the trash (completed ones included), or a new one (ADR-001). The candidates
 * are read when the sheet opens, and again when the chosen one is gone.
 */
export function RestoreDestinationSheet({
  onRestore,
  onClose,
}: RestoreDestinationSheetProps) {
  const load = useServerFn(loadRestoreDestinationsFn);
  const [topics, setTopics] = useState<TopicListView["topics"] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<Refusal | null>(null);
  const [pending, setPending] = useState(false);
  const form = useFocusKept<HTMLFormElement>(pending);
  const nameField = useRef<HTMLInputElement>(null);

  const read = useCallback(async () => {
    setLoadError(null);
    setTopics(null);
    try {
      const list = readServerFnResult(
        await load({}),
        isTopicList,
        "loadRestoreDestinationsFn",
      );
      setTopics(list.topics);
      setChoice((current) =>
        current === NEW_TOPIC || list.topics.some((t) => t.id === current)
          ? current
          : (list.topics[0]?.id ?? NEW_TOPIC),
      );
    } catch (failure) {
      setLoadError(displayFailure(failure, "トピックを読み込めませんでした。"));
    }
  }, [load]);

  useEffect(() => {
    void read();
  }, [read]);

  const submit = async () => {
    if (pending || choice === null) return;
    const newName = name.trim();
    if (choice === NEW_TOPIC) {
      const problem = nameProblem(newName);
      setNameError(problem);
      if (problem !== null) {
        nameField.current?.focus();
        return;
      }
    }
    setError(null);
    setPending(true);
    try {
      await onRestore(
        choice === NEW_TOPIC
          ? { kind: "new", name: newName, description: null }
          : { kind: "existing", topicId: choice },
      );
    } catch (failure) {
      const { kind } = toDisplayError(failure);
      if (kind === "notFound") {
        setError({
          message:
            "選んだトピックが見つかりません。ほかのトピックを選んでください。",
          retryable: false,
        });
        void read();
      } else if (kind === "business" && choice === NEW_TOPIC) {
        setNameError(displayFailure(failure, WHAT_FAILED));
      } else {
        setError({
          message: writingFailure(failure, WHAT_FAILED),
          retryable: true,
        });
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <SheetDialog title={TITLE} locked={pending} onClose={onClose}>
      <form
        noValidate
        aria-label={TITLE}
        aria-busy={pending}
        ref={form}
        tabIndex={-1}
        className="flex flex-col gap-md outline-none"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error === null ? null : (
          <InlineAlert
            retry={
              error.retryable
                ? { label: "再試行", onRetry: () => void submit() }
                : undefined
            }
          >
            {error.message}
          </InlineAlert>
        )}
        {loadError !== null ? (
          <InlineAlert retry={{ label: "再試行", onRetry: () => void read() }}>
            {loadError}
          </InlineAlert>
        ) : topics === null ? (
          <LoadingRow label="読み込み中…" />
        ) : (
          <OptionList
            label={TITLE}
            disabled={pending}
            value={choice}
            onChange={(next) => {
              setChoice(next);
              setError(null);
            }}
            options={[
              ...topics.map((topic) => ({
                value: topic.id,
                label: topicLabel(topic.name, topic.status === "archived"),
                icon: "topic" as const,
              })),
              { value: NEW_TOPIC, label: "トピックを作成", icon: "plus" },
            ]}
          />
        )}
        {topics !== null && choice === NEW_TOPIC ? (
          <Card field>
            <FormGroup label="トピック名" error={nameError} inSheet>
              {(control) => (
                <input
                  {...control}
                  ref={nameField}
                  type="text"
                  name="name"
                  autoComplete="off"
                  placeholder="名前を入力"
                  value={name}
                  readOnly={pending}
                  onChange={(event) => {
                    setName(event.target.value);
                    setNameError(null);
                  }}
                  className="w-full min-w-[0] bg-transparent text-field font-medium text-ink outline-none placeholder:text-muted"
                />
              )}
            </FormGroup>
          </Card>
        ) : null}
        <Button
          variant="primary"
          type="submit"
          disabled={pending || topics === null}
          busy={pending}
        >
          {pending
            ? "復元中…"
            : choice === NEW_TOPIC
              ? "作成して復元"
              : "ここに復元"}
        </Button>
      </form>
    </SheetDialog>
  );
}
