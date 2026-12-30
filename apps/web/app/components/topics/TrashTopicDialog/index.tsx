"use client";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

export const TOPIC_TRASHED_MESSAGE = "トピックをゴミ箱に移動しました";

export type TrashTopicDialogProps = Readonly<{
  /** The topic asked about; `null` while nothing is. */
  topic: Readonly<{ name: string; documentCount: number }> | null;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>;

/** The question before a topic goes to the trash with its documents (P-06, P-07). */
export function TrashTopicDialog({
  topic,
  pending,
  onConfirm,
  onCancel,
}: TrashTopicDialogProps) {
  if (topic === null) return null;
  const { name, documentCount } = topic;
  return (
    <ConfirmDialog
      open
      title="トピックをゴミ箱に移動しますか？"
      description={
        documentCount === 0
          ? `「${name}」をゴミ箱に移動します。`
          : `「${name}」と、その中のドキュメント${documentCount}件をゴミ箱に移動します。`
      }
      confirmLabel="ゴミ箱に移動"
      pendingLabel="移動中"
      pending={pending}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
