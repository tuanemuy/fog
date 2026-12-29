"use client";

import type { TopicWithDocumentsView } from "@repo/core/application/knowledge/view";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { HeaderActions } from "@/components/layout/ShellSlots";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
import { useToast } from "@/components/ui/Toast";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { createTopicFn } from "../actions";
import { isTopicResult } from "../schema";
import type { TopicDraft } from "../TopicForm";
import { TopicSheet } from "../TopicSheet";

type Creation = Readonly<{
  /** What was created on this visit, the newest first. */
  created: readonly TopicWithDocumentsView[];
  openCreate: () => void;
  hideButton: (hidden: boolean) => void;
}>;

const CreationContext = createContext<Creation | null>(null);

/** The creation around the list. */
export function useTopicCreation(): Creation {
  const creation = useContext(CreationContext);
  if (creation === null) {
    throw new Error("The topic list must be drawn inside a TopicCreation");
  }
  return creation;
}

/**
 * Takes 新規トピック out of the header while `hidden`: an empty list has an
 * invitation of its own.
 */
export function useHiddenCreateButton(hidden: boolean): void {
  const { hideButton } = useTopicCreation();
  useLayoutEffect(() => {
    if (!hidden) return;
    hideButton(true);
    return () => hideButton(false);
  }, [hidden, hideButton]);
}

/**
 * P-06's header and its 「トピックを作成」, which need nothing of the list:
 * they stand around it, so that they work while it loads and a draft outlives
 * its arrival.
 */
export function TopicCreation({ children }: Readonly<{ children: ReactNode }>) {
  const router = useRouter();
  const toast = useToast();
  const create = useServerFn(createTopicFn);
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<readonly TopicWithDocumentsView[]>([]);
  const [buttonHidden, hideButton] = useState(false);

  const createTopic = async (draft: TopicDraft) => {
    const topic = readServerFnResult(
      await create({ data: draft }),
      isTopicResult,
      "createTopicFn",
    );
    setCreated((current) => [{ ...topic, documents: [] }, ...current]);
    setOpen(false);
    toast("トピックを作成しました");
    void router.invalidate();
  };

  const creation = useMemo(
    () => ({ created, openCreate: () => setOpen(true), hideButton }),
    [created],
  );
  return (
    <CreationContext.Provider value={creation}>
      <TopicsHeader
        create={buttonHidden ? "hidden" : { onPress: creation.openCreate }}
      />
      {children}
      {open ? (
        <TopicSheet
          title="トピックを作成"
          submitLabel="作成する"
          pendingLabel="作成中…"
          whatFailed="作成できませんでした。"
          onSubmit={createTopic}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </CreationContext.Provider>
  );
}

/**
 * The controls of P-06's header. `waiting` draws 新規トピック without an answer
 * to a press, for the route's pending screen: it is replaced as a whole when
 * the route is ready, and a sheet opened from it would go with it.
 */
export function TopicsHeader({
  create,
}: Readonly<{
  create: "waiting" | "hidden" | Readonly<{ onPress: () => void }>;
}>) {
  const press =
    typeof create === "string"
      ? { "aria-disabled": true }
      : { onClick: create.onPress };
  return (
    <HeaderActions>
      <span className="flex lg:hidden">
        <IconButtonLink
          to="/search"
          icon="search"
          label="検索"
          placement="round"
        />
      </span>
      {create === "hidden" ? null : (
        <>
          <span className="flex h-action lg:hidden">
            <Button variant="chip" {...press}>
              新規トピック
            </Button>
          </span>
          <span className="hidden lg:flex">
            <IconButton
              icon="plus"
              label="新規トピック"
              placement="round"
              {...press}
            />
          </span>
        </>
      )}
    </HeaderActions>
  );
}
