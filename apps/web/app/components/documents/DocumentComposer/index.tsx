"use client";

import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CARD_META_CLASS } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { stayingHere } from "@/presentation/stayingHere";
import { formatDateTime } from "@/presentation/time";
import { createDocumentFn } from "../actions";
import { DocumentForm } from "../DocumentForm";
import { type PickedMemo, SourceMemoPicker } from "../SourceMemoPicker";
import { isCreateDocumentResult } from "../schema";
import { useDocumentExit } from "../useDocumentExit";

export const NEW_DOCUMENT_TITLE = "新しいドキュメント";

/** P-09, create mode: a document under a topic, with the memos it came from. */
export function DocumentComposer({
  topicId,
  topicName,
}: Readonly<{ topicId: string; topicName: string }>) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const { cancel, openSaved } = useDocumentExit();
  const sourcesId = useId();
  const [picked, setPicked] = useState<readonly PickedMemo[]>([]);
  const sources = useFocusKept<HTMLElement>(false, picked);
  const [picking, setPicking] = useState(false);

  return (
    <>
      <DocumentForm
        label="ドキュメントを作成"
        pageTitle={NEW_DOCUMENT_TITLE}
        topicName={topicName}
        submitLabel="作成"
        pendingLabel="作成中…"
        whatFailed="作成できませんでした。"
        onSubmit={async (draft) => {
          const created = readServerFnResult(
            await stayingHere(
              createDocumentFn({
                data: {
                  topicId,
                  ...draft,
                  sourceMemoIds: picked.map((memo) => memo.memoId),
                },
              }),
            ),
            isCreateDocumentResult,
            "createDocumentFn",
          );
          toast("ドキュメントを作成しました");
          await openSaved(created.id);
          return "saved";
        }}
        onCancel={() =>
          cancel(() =>
            router.navigate({ to: "/topics/$topicId", params: { topicId } }),
          )
        }
      >
        <section
          ref={sources}
          tabIndex={-1}
          aria-labelledby={sourcesId}
          className="outline-none"
        >
          <div className="flex items-center justify-between gap-md">
            <h2 id={sourcesId} className="text-body font-medium">
              元になるメモ（任意）
            </h2>
            <span className="-my-xs flex">
              <Button variant="text-sm-muted" onClick={() => setPicking(true)}>
                ＋ メモを選ぶ
              </Button>
            </span>
          </div>
          {picked.length === 0 ? null : (
            <ul className="mt-lg flex flex-col gap-lg">
              {picked.map((memo) => {
                const postedAt = formatDateTime(memo.postedAt, today);
                return (
                  <li
                    key={memo.memoId}
                    className="rounded-lg bg-surface px-xl py-lg"
                  >
                    <div className="flex items-start justify-between gap-md">
                      <p className="min-w-[0] text-label font-medium">
                        選択中　·　{postedAt}
                      </p>
                      <IconButton
                        icon="close"
                        label={`${postedAt}のメモを外す`}
                        placement="bare"
                        onClick={() =>
                          setPicked((current) =>
                            current.filter(
                              ({ memoId }) => memoId !== memo.memoId,
                            ),
                          )
                        }
                      />
                    </div>
                    <p className={CARD_META_CLASS}>{memo.snippet}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </DocumentForm>
      {/* Outside the form: its search field is a form of its own. */}
      {picking ? (
        <SourceMemoPicker
          picked={picked}
          onAdd={(memos) => {
            setPicked((current) => [...current, ...memos]);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}
