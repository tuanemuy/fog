"use client";

import type {
  TopicDetailView,
  TopicView,
} from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { useFocusKept } from "@/components/auth/useFocusKept";
import { KnowledgeBody } from "@/components/knowledge/KnowledgeBody";
import { TopicRail } from "@/components/knowledge/TopicRail";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { useHiddenRail } from "@/components/layout/ShellSlots";
import { ActionMenu, ActionMenuItem } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useToast } from "@/components/ui/Toast";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { trashTopicFn, updateTopicFn } from "../actions";
import { RelatedMemos } from "../RelatedMemos";
import { isTopicResult, isTrashTopicResult } from "../schema";
import { TopicDocuments } from "../TopicDocuments";
import { type TopicDraft, TopicForm } from "../TopicForm";
import { TOPIC_TRASHED_MESSAGE, TrashTopicDialog } from "../TrashTopicDialog";

type Failure = Readonly<{ message: string; retry: () => void }>;

/**
 * P-07. The topic's own changes are in-item ones, so they run here: 完了 shows
 * at once and goes back when it was refused, the name and the description are
 * edited in place of what is under the header, and a delete leaves for the
 * list. 完了 stands on the page and never shares the menu with the delete.
 */
export function TopicDetail({ detail }: Readonly<{ detail: TopicDetailView }>) {
  const router = useRouter();
  const toast = useToast();
  const update = useServerFn(updateTopicFn);
  const trash = useServerFn(trashTopicFn);
  const nameField = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [switching, startSwitch] = useTransition();
  const [deleting, startDelete] = useTransition();
  // What the last save answered, until the refetched topic has caught up.
  const [saved, setSaved] = useState<TopicView | null>(null);
  const topic =
    saved !== null &&
    saved.id === detail.topic.id &&
    saved.version > detail.topic.version
      ? saved
      : detail.topic;
  const [done, showDone] = useOptimistic(topic.status === "archived");
  useHiddenRail(detail.documents.length === 0);

  const page = useFocusKept<HTMLDivElement>(switching || deleting, failure);
  // The form and the page replace each other, so what had the focus is gone. In
  // an effect, because the menu that led here hands its own focus back first.
  useEffect(() => {
    if (!editing) return;
    nameField.current?.focus();
    return () => editButton.current?.focus();
  }, [editing]);

  const save = async (draft: TopicDraft) => {
    setSaved(
      readServerFnResult(
        await update({ data: { topicId: topic.id, ...draft } }),
        isTopicResult,
        "updateTopicFn",
      ),
    );
    setEditing(false);
    toast("変更を保存しました");
    void router.invalidate();
  };

  const switchDone = (archived: boolean) => {
    setFailure(null);
    startSwitch(async () => {
      showDone(archived);
      try {
        const answer = readServerFnResult(
          await update({ data: { topicId: topic.id, archived } }),
          isTopicResult,
          "updateTopicFn",
        );
        setSaved(answer);
        void router.invalidate();
      } catch (error) {
        setFailure({
          message: displayFailure(
            error,
            archived
              ? "完了にできませんでした。"
              : "進行中に戻せませんでした。",
          ),
          retry: () => switchDone(archived),
        });
      }
    });
  };

  const runDelete = () => {
    setFailure(null);
    startDelete(async () => {
      let trashed = false;
      try {
        readServerFnResult(
          await trash({ data: { topicId: topic.id } }),
          isTrashTopicResult,
          "trashTopicFn",
        );
        trashed = true;
        toast(TOPIC_TRASHED_MESSAGE);
        // Everything the router holds was read before this delete, the topic
        // list ahead included. Dropping the cache is what makes that list
        // load fresh, and it is the only reconciliation that leaves this
        // screen's own loader alone: `router.invalidate()` ends in `load()`,
        // which re-runs the loaders of the matches still mounted whenever
        // they are stale (`staleTime: 0` under `pnpm dev`) — this one would
        // answer not found and draw it over the page before the navigation
        // lands.
        router.clearCache();
        await router.navigate({ to: "/topics" });
        // The screen just left is in the cache now, holding the topic that
        // is no longer there.
        router.clearCache();
      } catch (error) {
        // Either way the dialog has had its answer; leaving it open would let
        // a second confirm send an id that is already in the trash.
        setConfirming(false);
        // Past the server's confirmation a failure is the navigation's, and
        // reporting it here would call a finished delete failed.
        if (trashed) return;
        setFailure({
          message: displayFailure(error, "削除できませんでした。"),
          retry: runDelete,
        });
      }
    });
  };

  const startEditing = () => {
    setFailure(null);
    setEditing(true);
  };

  return (
    <div
      ref={page}
      tabIndex={-1}
      className="flex flex-1 flex-col font-base outline-none"
      aria-busy={switching || deleting}
    >
      <ScreenHeader
        title={topic.name}
        back="/topics"
        actions={
          <ActionMenu label={topic.name} placement="round">
            <ActionMenuItem icon="edit" onSelect={startEditing}>
              名前と説明を編集
            </ActionMenuItem>
            <ActionMenuItem
              icon="delete"
              tone="danger"
              onSelect={() => setConfirming(true)}
            >
              トピックを削除
            </ActionMenuItem>
          </ActionMenu>
        }
      />
      <KnowledgeBody>
        {editing ? (
          <TopicForm
            label="名前と説明を編集"
            initial={topic}
            submitLabel="保存"
            pendingLabel="保存中…"
            whatFailed="保存できませんでした。"
            nameRef={nameField}
            onSubmit={save}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div className="flex flex-col gap-2xl">
            <div className="flex flex-col gap-lg">
              {topic.description === null ? null : (
                <p className="whitespace-pre-wrap text-meta font-regular text-muted wrap-anywhere">
                  {topic.description}
                </p>
              )}
              <div className="flex flex-wrap gap-sm">
                <Button
                  variant={done ? "chip-current" : "chip"}
                  // Not `disabled`, which would drop the focus of whoever
                  // pressed it.
                  aria-disabled={switching}
                  onClick={() => {
                    if (!switching) switchDone(!done);
                  }}
                >
                  {done ? "進行中に戻す" : "完了にする"}
                </Button>
                <Button ref={editButton} variant="chip" onClick={startEditing}>
                  編集
                </Button>
              </div>
              {failure === null ? null : (
                <InlineAlert
                  retry={{ label: "再試行", onRetry: failure.retry }}
                >
                  {failure.message}
                </InlineAlert>
              )}
            </div>
            <TopicDocuments topicId={topic.id} documents={detail.documents} />
            <RelatedMemos memos={detail.relatedMemos} />
          </div>
        )}
      </KnowledgeBody>
      {detail.documents.length === 0 ? null : (
        <TopicRail
          detail={{ ...detail, topic }}
          lastUpdate={detail.lastUpdate}
        />
      )}
      <TrashTopicDialog
        topic={
          confirming
            ? { name: topic.name, documentCount: detail.documents.length }
            : null
        }
        pending={deleting}
        onConfirm={runDelete}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
