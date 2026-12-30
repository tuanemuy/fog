"use client";

import { aiToolDefinitions } from "@repo/core/application/ai/toolDefinition";
import type {
  ConversationPageView,
  MessageView,
  UserMessageView,
} from "@repo/core/application/bot/view";
import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ScreenHeader } from "@/components/layout/PageHeader";
import { ActionMenu, ActionMenuItem } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import {
  ConversationSession,
  type FoundReply,
} from "@/presentation/bot/conversationSession";
import { LLM_PROVIDER_CLIENTS } from "@/presentation/bot/providers";
import { ResumePoint } from "@/presentation/bot/resumePoint";
import { displayFailure } from "@/presentation/errorDisplay";
import { extractSerializedError } from "@/presentation/errorResponse";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { AccessNotice, READ_ONLY_TEXT } from "./AccessNotice";
import { ApprovalCard, type ApprovalSheet } from "./ApprovalCard";
import { deleteConversationFn } from "./actions";
import { BotRail } from "./BotRail";
import { Composer, isSendable } from "./Composer";
import type { LoadedBot } from "./ConversationList";
import { ConversationMissing } from "./ConversationMissing";
import { conversationName } from "./conversationName";
import { DefaultPromptNotice } from "./DefaultPromptNotice";
import { MessageList } from "./MessageList";
import { ModelLine } from "./ModelLine";
import { pendingStarts } from "./pendingStarts";
import { RenameSheet } from "./RenameSheet";
import {
  HaltNotice,
  haltOffersResume,
  OmittedCard,
  ResumeCard,
  RunningNotice,
  requestFailureMessage,
  type SessionAct,
  StoppedCard,
} from "./SessionNotices";
import { isDeleteConversationResult } from "./schema";
import { useBot } from "./useBot";
import { useBotOverlays } from "./useBotOverlays";
import { useConversationServer } from "./useConversationServer";
import { useStickToBottom } from "./useStickToBottom";

type Opened =
  | Readonly<{ kind: "rename" | "delete" | "summary" }>
  | Readonly<{ kind: "approval"; toolCallId: string; sheet: ApprovalSheet }>;

/** Asked of the conversation as it is read then, once nothing else is opened. */
type Question = Readonly<{ last: MessageView | undefined }> &
  (
    | Readonly<{ kind: "edit" }>
    | Readonly<{ kind: "regenerate"; reply: FoundReply }>
  );

/**
 * P-15's conversation at `/bot/:id`. Mount it once per conversation: from
 * then on the session holds what is shown, and takes what the route loads again.
 */
export function Conversation({
  loaded,
  page,
}: Readonly<{ loaded: LoadedBot; page: ConversationPageView }>) {
  const { userId, conversations } = loaded;
  const { conversationId } = page.conversation;
  const router = useRouter();
  const toast = useToast();
  const server = useConversationServer();
  const deleteConversation = useServerFn(deleteConversationFn);

  const bot = useBot({ loaded, messages: page.messages });
  const overlays = useBotOverlays(bot, { leaveLabel: "会話に戻る" });
  const latestBot = useRef(bot);
  useLayoutEffect(() => {
    latestBot.current = bot;
  });
  const [session] = useState(
    () =>
      new ConversationSession(page, {
        server,
        clients: LLM_PROVIDER_CLIENTS,
        readKey: (provider) => browserApiKeyStore.get(userId, provider),
        tools: aiToolDefinitions(),
        settings: () => {
          const { access, choice, status: current } = latestBot.current;
          const { systemPrompt, guidance } = current.settings;
          return {
            botEnabled: current.botEnabled,
            systemPrompt:
              systemPrompt.kind === "custom"
                ? systemPrompt.text
                : guidance.text,
            model: access === "ready" ? (choice ?? null) : null,
          };
        },
        onBotRefused: () => {
          latestBot.current.refreshStatus().catch(() => {});
        },
      }),
  );
  const state = useSyncExternalStore(
    session.subscribe,
    session.getState,
    session.getState,
  );
  // React hides a screen that waits for the next one, and then undoes only
  // the layout effects.
  useLayoutEffect(() => session.enter(), [session]);

  const { messages, activity, halt, conversation } = state;
  const last = messages.at(-1);
  const idle = activity.kind === "idle";
  const usable = bot.access === "ready" && !!bot.choice;
  const canAct = usable && idle && !state.reloadFailed;

  const [act, setAct] = useState<SessionAct | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<Readonly<{
    message: UserMessageView;
    text: string;
  }> | null>(null);
  const [saving, setSaving] = useState(false);
  /** The text written was not recorded, and is still in the composer. */
  const [unsaved, setUnsaved] = useState(false);
  const waiting =
    last?.role === "assistant" && ResumePoint.of(last).kind !== "botTurn"
      ? last.toolCalls.filter(
          ({ state: { status: callStatus } }) =>
            callStatus === "awaitingApproval",
        )
      : [];
  const first = waiting[0];
  const [lastOpened, setOpened] = useState<Opened | null>(null);
  // What was opened over a call goes with it.
  const opened =
    lastOpened?.kind === "approval" &&
    lastOpened.toolCallId !== first?.toolCallId
      ? null
      : lastOpened;
  const [lastAsked, setQuestion] = useState<Question | null>(null);
  // A name that failed may have read it again: it is another conversation then.
  const question = lastAsked?.last === last ? lastAsked : null;
  const asking =
    opened === null && overlays.sheet === null && overlays.step === null
      ? question
      : null;
  useEffect(() => {
    if (opened === null && question === null) session.takeReload(page);
  }, [opened, question, page, session]);
  const [older, setOlder] = useState<"idle" | "loading" | "failed">("idle");
  const composer = useRef<HTMLTextAreaElement>(null);
  const region = useFocusKept<HTMLDivElement>(!idle);
  useStickToBottom(
    region,
    overlays.step === null,
    messages[0]?.messageId,
    state,
  );

  /** What the session holds from here on is no longer about the text written. */
  const begin = (next: SessionAct) => {
    setQuestion(null);
    setAct(next);
    setUnsaved(false);
  };
  /** Reads back to what a question is about; only its failure is told in place of an earlier one. */
  const readBack = async <T,>(act: SessionAct, read: () => Promise<T>) => {
    const { halt: told } = session.getState();
    const found = await read();
    if (session.getState().halt !== told) {
      setAct(act);
      setUnsaved(act === "edit");
    }
    return found;
  };
  const resume = () => {
    begin("resume");
    void session.resume();
  };

  // The first reply to a conversation that was just begun here.
  const [begun] = useState(() => pendingStarts.has(conversationId));
  const began = useRef(false);
  useEffect(() => {
    pendingStarts.delete(conversationId);
  }, [conversationId]);
  useEffect(() => {
    if (!begun || began.current || !usable) return;
    began.current = true;
    setAct("send");
    void session.resume();
  }, [begun, usable, session]);

  const submit = async (kind: "send" | "edit") => {
    if (kind === "edit" && editing === null) return;
    begin(kind);
    setSaving(true);
    const recorded =
      kind === "edit" && editing !== null
        ? await session.edit(editing.message.messageId, editing.text)
        : await session.send(draft);
    setSaving(false);
    if (!recorded) {
      setUnsaved(true);
    } else if (kind === "edit") {
      setEditing(null);
    } else {
      setDraft("");
    }
  };
  const submitEdit = async () => {
    if (editing === null) return;
    setSaving(true);
    const leavesWrites = await readBack("edit", () =>
      session.leavesWritesAfter(editing.message.messageId),
    );
    setSaving(false);
    if (leavesWrites === null) return;
    if (leavesWrites) {
      setQuestion({ kind: "edit", last });
    } else {
      void submit("edit");
    }
  };

  const regenerate = (reply: FoundReply) => {
    begin("regenerate");
    setEditing(null);
    void session.regenerate(reply);
  };
  const askToRegenerate = async (messageId: string) => {
    const reply = await readBack("read", () => session.findReply(messageId));
    if (reply === null) return;
    if (reply.leavesWrites) {
      setQuestion({ kind: "regenerate", reply, last });
    } else {
      regenerate(reply);
    }
  };

  const compact = () => {
    setOpened(null);
    begin("compact");
    void session.compact();
  };
  const loadOlder = async () => {
    setOlder("loading");
    try {
      await session.loadOlder();
      setOlder("idle");
    } catch {
      setOlder("failed");
    }
  };

  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteIt = async () => {
    setDeleting(true);
    setDeleteError(null);
    let alreadyGone = false;
    try {
      readServerFnResult(
        await deleteConversation({ data: { conversationId } }),
        isDeleteConversationResult,
        "deleteConversation",
      );
    } catch (error) {
      const failure = extractSerializedError(error);
      if (
        failure.kind !== "notFound" ||
        failure.code !== BotErrorCode.ConversationNotFound
      ) {
        setDeleteError(displayFailure(error, "会話を削除できませんでした。"));
        setDeleting(false);
        return;
      }
      alreadyGone = true;
    }
    toast(alreadyGone ? "会話はすでに削除されています" : "会話を削除しました");
    await router.navigate({ to: "/bot", replace: true });
  };

  if (state.missing) return <ConversationMissing />;

  const onBotTurn =
    last !== undefined && ResumePoint.of(last).kind === "botTurn";
  const stopped =
    last?.role === "assistant" && last.completion === "stopped" ? last : null;

  const composes = canAct && (editing !== null || last?.role !== "user");
  const canSubmit = composes && isSendable(editing?.text ?? draft);
  const unsavedAlert =
    unsaved &&
    !saving &&
    halt?.kind === "requestFailed" &&
    !state.reloadFailed ? (
      <InlineAlert
        retry={
          canSubmit
            ? editing === null
              ? { label: "再送信", onRetry: () => void submit("send") }
              : { label: "再試行", onRetry: () => void submitEdit() }
            : undefined
        }
      >
        {requestFailureMessage(
          halt.error,
          editing === null
            ? "メッセージを保存できませんでした。"
            : "編集内容を保存できませんでした。",
        )}
      </InlineAlert>
    ) : null;

  return (
    <>
      <BotRail recent={conversations.items} bot={bot} overlays={overlays} />
      {overlays.step ?? (
        <>
          <ScreenHeader
            title={conversationName(conversation)}
            clamped
            back="/bot"
            actions={
              <ActionMenu label="会話の操作" placement="round">
                <ActionMenuItem
                  icon="edit"
                  onSelect={() => setOpened({ kind: "rename" })}
                >
                  会話の名前を変更
                </ActionMenuItem>
                <ActionMenuItem
                  icon="history"
                  onSelect={() => setOpened({ kind: "summary" })}
                >
                  会話を要約する
                </ActionMenuItem>
                <ActionMenuItem
                  icon="settings"
                  onSelect={overlays.openSettings}
                >
                  bot の設定
                </ActionMenuItem>
                <ActionMenuItem
                  icon="shield"
                  onSelect={() => overlays.openKeys()}
                >
                  API キーを管理
                </ActionMenuItem>
                <ActionMenuItem
                  icon="delete"
                  tone="danger"
                  onSelect={() => setOpened({ kind: "delete" })}
                >
                  会話を削除
                </ActionMenuItem>
              </ActionMenu>
            }
          />
          <div
            ref={region}
            tabIndex={-1}
            className="flex flex-1 flex-col gap-xl pt-md font-base outline-none lg:pt-xs"
          >
            {state.hasOlder ? (
              older === "failed" ? (
                <InlineAlert
                  retry={{
                    label: "再試行",
                    onRetry: () => void loadOlder(),
                  }}
                >
                  以前のメッセージを読み込めませんでした。
                </InlineAlert>
              ) : (
                <div className="flex justify-center">
                  <Button
                    variant="text-sm-muted"
                    disabled={older === "loading" || !idle}
                    busy={older === "loading"}
                    onClick={() => void loadOlder()}
                  >
                    以前のメッセージを表示
                  </Button>
                </div>
              )
            ) : null}
            <MessageList
              messages={messages}
              digest={state.digest}
              editing={editing?.message.messageId ?? null}
              locked={!canAct}
              onEdit={(message) => {
                setUnsaved(false);
                setEditing({ message, text: message.text });
                composer.current?.focus();
              }}
              onRegenerate={(messageId) => void askToRegenerate(messageId)}
              approval={
                first === undefined || !idle ? null : (
                  <ApprovalCard
                    call={first}
                    open={opened?.kind === "approval" ? opened.sheet : null}
                    onOpen={(sheet) =>
                      setOpened(
                        sheet && {
                          kind: "approval",
                          toolCallId: first.toolCallId,
                          sheet,
                        },
                      )
                    }
                    waiting={waiting.length}
                    alike={
                      waiting.filter(({ tool }) => tool === first.tool).length -
                      1
                    }
                    disabled={!canAct}
                    onApprove={(alwaysAllow) => {
                      begin("approve");
                      void session.approve(first.toolCallId, alwaysAllow);
                    }}
                    onReject={(reason) => {
                      begin("reject");
                      void session.reject(first.toolCallId, reason);
                    }}
                  />
                )
              }
            />
            <RunningNotice activity={activity} act={act} />
            {state.reloadFailed ? (
              <InlineAlert
                retry={{
                  label: "再読み込み",
                  onRetry: () => session.retryReload(),
                }}
              >
                会話を再読み込みできませんでした。
              </InlineAlert>
            ) : null}
            {idle && !state.reloadFailed && last !== undefined ? (
              <>
                {halt === null ||
                halt.kind === "callLimit" ||
                unsaved ? null : (
                  <HaltNotice
                    halt={halt}
                    act={act}
                    onBotTurn={onBotTurn && canAct}
                    canCompact={canAct && session.canCompact()}
                    overlays={overlays}
                    onResume={resume}
                    onCompact={compact}
                  />
                )}
                {onBotTurn && !(haltOffersResume(halt) && act !== "compact") ? (
                  <ResumeCard
                    last={last}
                    callLimit={halt?.kind === "callLimit"}
                    disabled={!canAct}
                    onResume={resume}
                  />
                ) : null}
                {stopped === null ? null : (
                  <StoppedCard
                    empty={stopped.text === ""}
                    disabled={!canAct}
                    onRegenerate={() => void askToRegenerate(stopped.messageId)}
                  />
                )}
              </>
            ) : null}
            {state.omitsOlder ? <OmittedCard /> : null}
            <DefaultPromptNotice bot={bot} overlays={overlays} />
            <AccessNotice
              bot={bot}
              overlays={overlays}
              waiting={first !== undefined}
              notStarted={{
                title: "bot を使い始める",
                text: READ_ONLY_TEXT,
                action: "キーを登録して有効化",
              }}
            />
            {!idle && !saving ? (
              <div className="sticky bottom-[0] z-10 mt-auto -mb-screen-end flex flex-col bg-canvas pt-sm pb-safe-bottom">
                <Button variant="secondary" onClick={() => session.stop()}>
                  停止
                </Button>
              </div>
            ) : (
              <Composer
                inputRef={composer}
                text={editing?.text ?? draft}
                onChange={(text) =>
                  editing === null
                    ? setDraft(text)
                    : setEditing({ ...editing, text })
                }
                onSend={() =>
                  editing === null ? void submit("send") : void submitEdit()
                }
                sendLabel={editing === null ? "送信" : "編集を保存して送信"}
                disabled={!composes}
                pending={saving}
                error={
                  editing !== null && editing.text.trim() === ""
                    ? "空のメッセージは保存できません。"
                    : null
                }
                model={<ModelLine bot={bot} onOpen={overlays.openModels} />}
                above={
                  <>
                    {unsavedAlert}
                    {editing === null ? null : (
                      <p className="flex items-center gap-sm text-control font-medium text-muted">
                        メッセージを編集中
                        <span aria-hidden="true">·</span>
                        <Button
                          variant="text-sm"
                          disabled={saving}
                          onClick={() => {
                            setEditing(null);
                            setUnsaved(false);
                          }}
                        >
                          キャンセル
                        </Button>
                      </p>
                    )}
                  </>
                }
              />
            )}
          </div>
        </>
      )}
      {opened?.kind === "rename" ? (
        <RenameSheet
          name={conversationName(conversation)}
          onRename={(title) => session.rename(title)}
          onClose={() => setOpened(null)}
        />
      ) : null}
      {opened?.kind === "summary" ? (
        <SheetDialog title="会話の要約" onClose={() => setOpened(null)}>
          <div className="flex flex-col gap-lg">
            <p className="text-body font-medium text-muted">
              {session.canCompact()
                ? "ここまでの会話を要約して、モデルに送る量を減らします。元のメッセージは会話に残ります。"
                : "新しく要約できるメッセージがありません。"}
            </p>
            <Button
              variant="primary"
              disabled={!canAct || !session.canCompact()}
              onClick={compact}
            >
              会話を要約する
            </Button>
          </div>
        </SheetDialog>
      ) : null}
      <ConfirmDialog
        open={asking?.kind === "edit"}
        title="編集を保存しますか？"
        description="これ以降の会話は消えます。bot が fog に書き込んだ内容は残ります。"
        confirmLabel="保存"
        pendingLabel="保存しています…"
        onConfirm={() => void submit("edit")}
        onCancel={() => setQuestion(null)}
      />
      <ConfirmDialog
        open={asking?.kind === "regenerate"}
        title="返事を再生成しますか？"
        description="これ以降の会話は消えます。bot が fog に書き込んだ内容は残ります。"
        confirmLabel="再生成"
        pendingLabel="再生成しています…"
        onConfirm={() => {
          if (asking?.kind === "regenerate") regenerate(asking.reply);
        }}
        onCancel={() => setQuestion(null)}
      />
      <ConfirmDialog
        open={opened?.kind === "delete"}
        title="会話を削除しますか？"
        description="ゴミ箱には移動しません。削除した会話は元に戻せません。"
        confirmLabel="削除する"
        pendingLabel="削除しています…"
        pending={deleting}
        onConfirm={() => void deleteIt()}
        onCancel={() => {
          setOpened(null);
          setDeleteError(null);
        }}
      >
        {deleteError === null ? null : <InlineAlert>{deleteError}</InlineAlert>}
      </ConfirmDialog>
      {overlays.sheet}
    </>
  );
}
