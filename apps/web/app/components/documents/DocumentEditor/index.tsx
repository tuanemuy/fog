"use client";

import type {
  DocumentConflictView,
  DocumentView,
} from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { actorLabel } from "@/components/timeline/actorLabel";
import { FormGroup } from "@/components/ui/FormGroup";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { TEXT_INPUT_CLASS } from "@/components/ui/TextField/styles";
import { useToast } from "@/components/ui/Toast";
import { useToday } from "@/components/ui/Today";
import { isOptimisticLockFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { stayingHere } from "@/presentation/stayingHere";
import { formatDateTime } from "@/presentation/time";
import { editDocumentFn } from "../actions";
import { DocumentForm } from "../DocumentForm";
import { isEditDocumentResult } from "../schema";
import { useDocumentExit } from "../useDocumentExit";

/**
 * P-09, edit mode. The save carries the version the editor opened with; when
 * somebody else got there first it is not written, and the next save, on top
 * of what they left, is the user's answer to the notice.
 */
export function DocumentEditor({
  document,
  topicName,
}: Readonly<{ document: DocumentView; topicName: string }>) {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const { cancel, openSaved } = useDocumentExit();
  const noteId = useId();
  const [changeReason, setChangeReason] = useState("");
  // Held apart from `document.version`, so a refetch while the editor is open
  // cannot hide another writer.
  const [openedVersion] = useState(document.version);
  const [conflict, setConflict] = useState<DocumentConflictView | null>(null);
  const reason = changeReason.trim();

  return (
    <DocumentForm
      label="ドキュメントを編集"
      topicName={topicName}
      initial={document}
      submitLabel={conflict === null ? "保存" : "上書き保存"}
      pendingLabel="保存中…"
      whatFailed="保存できませんでした。"
      notice={
        conflict === null ? null : (
          <InlineAlert>
            <p>
              編集中に{actorLabel(conflict.latestRevision.actor)}
              がドキュメントを更新しました。あなたの編集内容で上書きしますか？
            </p>
            <p className="mt-xs text-muted">
              {[
                `「${conflict.currentTitle}」`,
                formatDateTime(conflict.latestRevision.createdAt, today),
                `変更理由: ${conflict.latestRevision.changeReason}`,
              ].join("　·　")}
            </p>
          </InlineAlert>
        )
      }
      onSubmit={async (draft) => {
        try {
          const result = readServerFnResult(
            await stayingHere(
              editDocumentFn({
                data: {
                  documentId: document.id,
                  ...draft,
                  changeReason: reason === "" ? null : reason,
                  expectedVersion: conflict?.currentVersion ?? openedVersion,
                },
              }),
            ),
            isEditDocumentResult,
            "editDocumentFn",
          );
          if (result.result === "conflict") {
            setConflict(result.conflict);
            return "held";
          }
          toast(
            result.result === "saved"
              ? "ドキュメントを保存しました"
              : "変更はありません",
          );
        } catch (failure) {
          // The rare race past the conflict check: refetch what it left.
          if (isOptimisticLockFailure(failure)) await router.invalidate();
          throw failure;
        }
        await openSaved(document.id);
        return "saved";
      }}
      onCancel={() =>
        cancel(() =>
          router.navigate({
            to: "/documents/$documentId",
            params: { documentId: document.id },
          }),
        )
      }
    >
      <div className="w-full lg:max-w-auth">
        <FormGroup label="変更理由（任意）">
          {(control) => (
            <>
              <input
                {...control}
                aria-describedby={reason === "" ? noteId : undefined}
                name="changeReason"
                type="text"
                autoComplete="off"
                value={changeReason}
                onChange={(event) => setChangeReason(event.target.value)}
                className={TEXT_INPUT_CLASS}
              />
              {reason === "" ? (
                <p
                  id={noteId}
                  className="mt-md text-meta font-regular text-muted"
                >
                  未入力の場合は「手動編集」と記録されます。
                </p>
              ) : null}
            </>
          )}
        </FormGroup>
      </div>
    </DocumentForm>
  );
}
