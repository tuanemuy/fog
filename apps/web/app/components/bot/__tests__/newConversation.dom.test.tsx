import { BotErrorCode } from "@repo/core/domain/bot/errorCode";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import { withShell } from "@/components/__tests__/shellFrame";
import {
  lostAnswer,
  systemFailure,
} from "@/presentation/bot/__tests__/fakeConversationServer";
import { M1 } from "@/presentation/bot/__tests__/sessionScreen";
import { browserModelPreferenceStore } from "@/presentation/bot/modelPreferenceStore";
import { AppServerError } from "@/presentation/errorResponse";
import { type Attachment, NewConversation } from "../NewConversation";
import { pendingStarts } from "../pendingStarts";
import {
  backend,
  keepKey,
  listItem,
  ON_OLD_DEFAULT,
  USER,
} from "./fakeBackend";
import {
  browserRead,
  button,
  composer,
  press,
  settingsFromNotice,
  write,
} from "./screenQueries";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/components/bot/actions", async () => {
  const { fakeActions } = await import("./fakeBackend");
  return fakeActions;
});
vi.mock("@/presentation/bot/providers", async () => {
  const { fakeClients } = await import("./fakeBackend");
  return { LLM_PROVIDER_CLIENTS: fakeClients };
});

const MEMO: Attachment = {
  kind: "memo",
  memo: {
    id: "memo-1",
    body: "朝の川沿い",
    postedAt: new Date("2026-06-18T01:24:00.000Z"),
  },
};

beforeEach(async () => {
  window.localStorage.clear();
  pendingStarts.clear();
  backend.reset();
  await keepKey();
  await browserModelPreferenceStore.put(USER, M1.provider, M1.model);
});

async function open(attached: Attachment = { kind: "none" }) {
  const result = await renderWithRouter(
    withShell(<NewConversation loaded={backend.loaded} attached={attached} />),
    { path: "/bot/new" },
  );
  await browserRead();
  return result;
}
const pathOf = ({ router }: Awaited<ReturnType<typeof open>>) =>
  router.state.location.pathname;

describe("a new conversation", () => {
  it("is made by the first message, and not before", async () => {
    const opened = await open(MEMO);
    expect(screen.getByRole("heading", { name: "相談するメモ" })).toBeDefined();
    expect(screen.getByText("朝の川沿い")).toBeDefined();
    expect(button("送信").disabled).toBe(true);
    expect(backend.sent).toEqual([]);
    write("まとめて");
    press("送信");
    await waitFor(() => expect(pathOf(opened)).toBe("/bot/c1"));
    expect(backend.inputsOf("startConversation")).toEqual([
      { text: "まとめて", attachedMemoId: "memo-1" },
    ]);
    // The conversation's own screen makes the reply.
    expect(pendingStarts.has("c1")).toBe(true);
  });

  it("keeps the text when it could not be made", async () => {
    const opened = await open();
    backend.fail("startConversation", systemFailure());
    write("消えないで");
    press("送信");
    expect(
      await screen.findByText(
        "会話を作成できませんでした。下書きは残っています。",
      ),
    ).toBeDefined();
    expect(composer().value).toBe("消えないで");
    press("再送信");
    await waitFor(() => expect(pathOf(opened)).toBe("/bot/c1"));
  });

  it("is not sent again while the text cannot be", async () => {
    await open();
    backend.fail("startConversation", systemFailure());
    write("消えないで");
    press("送信");
    await screen.findByRole("button", { name: "再送信" });
    write(" ");
    expect(screen.queryByRole("button", { name: "再送信" })).toBeNull();
    write("あ".repeat(20_001));
    expect(screen.queryByRole("button", { name: "再送信" })).toBeNull();
  });

  it("says that the default instructions changed, and keeps the text meanwhile", async () => {
    backend.changeSettings(ON_OLD_DEFAULT);
    await open();
    write("書きかけ");
    settingsFromNotice();
    press("変更点を見る");
    press("自分の文のまま保存");
    await waitFor(() => expect(composer().value).toBe("書きかけ"));
    expect(screen.queryByText("標準の指示が更新されました")).toBeNull();
  });

  it("is made once, however often it is sent", async () => {
    const opened = await open();
    const release = backend.hold("startConversation");
    write("一度だけ");
    press("送信");
    await waitFor(() => expect(button("送信").disabled).toBe(true));
    fireEvent.keyDown(composer(), { key: "Enter", ctrlKey: true });
    release();
    await waitFor(() => expect(pathOf(opened)).toBe("/bot/c1"));
    expect(backend.inputsOf("startConversation")).toHaveLength(1);
  });

  it("finds out that the bot was disabled elsewhere when it is refused", async () => {
    await open();
    backend.botEnabled = false;
    backend.fail(
      "startConversation",
      new AppServerError({
        kind: "forbidden",
        code: BotErrorCode.BotNotEnabled,
        message: "disabled",
      } as never),
    );
    write("まだ使える？");
    press("送信");
    expect(
      await screen.findByRole("button", { name: "有効にし直す" }),
    ).toBeDefined();
    expect(composer().value).toBe("まだ使える？");
  });

  it("opens the one that was made when only the answer was lost, without a reply", async () => {
    const opened = await open();
    backend.fail("startConversation", lostAnswer());
    backend.conversations = [
      listItem("c9", {
        title: null,
        firstUserMessageHead: "届いた？",
        latestMessageHead: { role: "user", text: "届いた？" },
        messageCount: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ];
    write("届いた？");
    press("送信");
    await waitFor(() => expect(pathOf(opened)).toBe("/bot/c9"));
    expect(pendingStarts.size).toBe(0);
  });

  it("looks for what was made before it sends the same words again", async () => {
    const opened = await open();
    backend.fail("startConversation", lostAnswer());
    backend.fail("listConversations", lostAnswer());
    write("届いた？");
    press("送信");
    await screen.findByText(
      "会話を作成できたか確かめられませんでした。下書きは残っています。",
    );
    backend.conversations = [
      listItem("c9", {
        latestMessageHead: { role: "user", text: "届いた？" },
        messageCount: 1,
      }),
    ];
    press("再送信");
    await waitFor(() => expect(pathOf(opened)).toBe("/bot/c9"));
    expect(backend.inputsOf("startConversation")).toHaveLength(1);
  });

  it("goes on without a memo that is gone", async () => {
    await open({ kind: "missing" });
    write("それでも");
    expect(screen.getByText("メモが見つかりません")).toBeDefined();
    expect(button("送信").disabled).toBe(true);
    press("添付なしで始める");
    expect(button("送信").disabled).toBe(false);
    expect(composer().value).toBe("それでも");
  });

  it("finds out while sending that the memo is gone", async () => {
    await open(MEMO);
    backend.fail(
      "startConversation",
      new AppServerError({
        kind: "notFound",
        code: "ATTACHED_MEMO_NOT_FOUND",
        message: "gone",
      } as never),
    );
    write("まとめて");
    press("送信");
    expect(await screen.findByText("メモが見つかりません")).toBeDefined();
    expect(composer().value).toBe("まとめて");
  });

  it("asks for a model when none was ever picked", async () => {
    window.localStorage.clear();
    await keepKey();
    await open();
    write("質問");
    expect(screen.getByText("モデルが未選択です")).toBeDefined();
    expect(button("送信").disabled).toBe(true);
  });

  it("keeps the text while the bot is begun, or not", async () => {
    window.localStorage.clear();
    backend.botEnabled = false;
    await open(MEMO);
    write("書きかけ");
    expect(button("送信").disabled).toBe(true);
    press("キーを登録して有効化");
    press("新しい会話に戻る");
    expect(composer().value).toBe("書きかけ");
    expect(screen.getByText("朝の川沿い")).toBeDefined();

    press("キーを登録して有効化");
    press("使い始める");
    fireEvent.change(screen.getByLabelText("API キー"), {
      target: { value: "sk-ant-new" },
    });
    press("登録して有効化");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "同意して続ける",
      }),
    );
    // Then a model is asked for, over the text as it was.
    const models = await screen.findByRole("dialog", { name: "モデルを選択" });
    fireEvent.click(await within(models).findByText(/claude-sonnet-5/));
    fireEvent.click(within(models).getByRole("button", { name: "適用する" }));
    await waitFor(() => expect(button("送信").disabled).toBe(false));
    expect(composer().value).toBe("書きかけ");
  });
});
