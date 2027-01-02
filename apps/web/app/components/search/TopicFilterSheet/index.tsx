"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { OptionList } from "@/components/ui/OptionList";
import { SheetDialog } from "@/components/ui/SheetDialog";
import type { SearchTopic } from "../search";

const ALL = "";

export type TopicFilterSheetProps = Readonly<{
  topics: readonly SearchTopic[];
  /** The topic the search is narrowed to now. */
  topicId: string | undefined;
  onApply: (topicId: string | undefined) => void;
  onClose: () => void;
}>;

/** 「トピックで絞り込む」: every topic, completed ones included, or none. */
export function TopicFilterSheet({
  topics,
  topicId,
  onApply,
  onClose,
}: TopicFilterSheetProps) {
  const [chosen, setChosen] = useState(topicId ?? ALL);
  return (
    <SheetDialog title="トピックで絞り込む" onClose={onClose}>
      <div className="flex flex-col gap-md">
        <OptionList
          label="トピック"
          checked
          value={chosen}
          onChange={setChosen}
          options={[
            { value: ALL, label: "すべて", icon: "topic" },
            ...topics.map((topic) => ({
              value: topic.id,
              label: topicLabel(topic.name, topic.archived),
              icon: "topic" as const,
            })),
          ]}
        />
        <Button
          variant="primary"
          onClick={() => onApply(chosen === ALL ? undefined : chosen)}
        >
          適用する
        </Button>
      </div>
    </SheetDialog>
  );
}

/** 「春の展示　·　完了済み」, or the bare name of a topic still under way. */
export function topicLabel(name: string, archived: boolean): string {
  return archived ? `${name}　·　完了済み` : name;
}
