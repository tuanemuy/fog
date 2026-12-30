import type { TopicWithDocumentsView } from "@repo/core/application/knowledge/view";

/**
 * Something the server has confirmed on P-06 since the page was loaded. `at` is
 * when the answer arrived, by the browser's clock.
 */
export type TopicChange =
  | Readonly<{
      kind: "created" | "edited";
      at: number;
      topic: TopicWithDocumentsView;
    }>
  | Readonly<{ kind: "removed"; at: number; topicId: string }>;

/**
 * A loaded list with the changes it may not carry yet. A load that began after
 * a change has read it, so from then on the list alone says what there is: a
 * topic that came or went elsewhere since is not held back by what was done
 * here. For a topic in both, the higher `version` wins.
 *
 * Only the order outlives the load: a topic created here stays at the top,
 * where its author is looking for it, for as long as the record of it is given
 * (`TopicsBoard` lets it go once the screen was left and the list has read it).
 */
export function withChanges(
  listed: readonly TopicWithDocumentsView[],
  loadedAt: number,
  changes: readonly TopicChange[],
): readonly TopicWithDocumentsView[] {
  const byId = new Map(listed.map((topic) => [topic.id, topic]));
  for (const change of changes) {
    if (change.at <= loadedAt) continue;
    if (change.kind === "removed") {
      byId.delete(change.topicId);
      continue;
    }
    const known = byId.get(change.topic.id);
    if (
      known === undefined
        ? change.kind === "created"
        : known.version < change.topic.version
    ) {
      byId.set(change.topic.id, change.topic);
    }
  }
  const createdIds = changes
    .flatMap((change) => (change.kind === "created" ? [change.topic.id] : []))
    .reverse();
  return [
    ...createdIds.flatMap((id) => byId.get(id) ?? []),
    ...[...byId.values()].filter((topic) => !createdIds.includes(topic.id)),
  ];
}
