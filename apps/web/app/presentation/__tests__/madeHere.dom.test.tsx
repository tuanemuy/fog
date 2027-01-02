import type {
  AiClientConnectionView,
  CredentialView,
} from "@repo/core/application/identity/view";
import type { TopicView } from "@repo/core/application/knowledge/view";
import type { TimelineItemView } from "@repo/core/application/memo/view";
import type { TrashItemView } from "@repo/core/application/trash/view";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Feed,
  answers as mocks,
  open,
  type Router,
  serve,
} from "./productionRoutes";

/** Hoisted, as the mocks below are: they run before the imports do. */
function change(input: { data?: unknown }) {
  return mocks.change(input);
}

vi.mock("@/components/trash/actions", () => ({
  restoreMemoFn: change,
  restoreDocumentFn: change,
  restoreTopicFn: change,
  hardDeleteTrashItemFn: change,
  emptyTrashFn: change,
  listTrashFn: change,
  loadRestoreDestinationsFn: change,
}));
vi.mock("@/components/topics/actions", () => ({
  createTopicFn: change,
  updateTopicFn: change,
  trashTopicFn: change,
}));
vi.mock("@/components/settings/actions", () => ({
  changeTrashRetentionDaysFn: change,
  changePasswordFn: change,
  unlinkSsoCredentialFn: change,
  revokeAiClientConnectionFn: change,
  revokeAllAiClientConnectionsFn: change,
}));

const { AiConnectionsList } = await import(
  "@/components/settings/AiConnectionsList"
);
const { AiConnectionsPanel } = await import(
  "@/components/settings/AiConnectionsPanel"
);
const { CredentialList } = await import("@/components/settings/CredentialList");
const { RetentionForm } = await import("@/components/settings/RetentionForm");
const { TimelineBoard } = await import("@/components/timeline/TimelineBoard");
const { TopicDetail } = await import("@/components/topics/TopicDetail");
const { TopicList } = await import("@/components/topics/TopicList");
const { TrashBoard } = await import("@/components/trash/TrashBoard");

// The production router and route tree around the real screens: what is judged
// is what the router's cache shows of a screen that was left after a change.
//
// Limit: the screens are listed by hand. Add a new screen that has changes of
// its own.

const AT = new Date("2026-06-18T01:24:00Z");

const memo = (id: string, body: string, version = 1): TimelineItemView => ({
  id,
  body,
  postedAt: AT,
  updatedAt: AT,
  latestRevisionNumber: version,
  version,
  sourceDocuments: [],
});
const trashed = (id: string, excerpt: string): TrashItemView => ({
  kind: "memo",
  id,
  excerpt,
  trashedAt: AT,
  expiresAt: new Date("2026-07-18T01:24:00Z"),
});
const topic = (id: string, name: string, version = 0): TopicView => ({
  id,
  name,
  description: null,
  status: "active",
  version,
  createdAt: AT,
  updatedAt: AT,
});
const connection = (
  connectionId: string,
  clientName: string,
): AiClientConnectionView => ({
  connectionId,
  clientName,
  status: "active",
  connectedAt: AT,
  lastUsedAt: null,
  revokedAt: null,
});
const CREDENTIALS: CredentialView[] = [
  { credentialId: "c1", kind: "email", label: "", usableForLogin: true },
  { credentialId: "c2", kind: "sso", label: "google", usableForLogin: true },
];
const CONNECTIONS = [
  connection("a1", "残る接続"),
  connection("a2", "消える接続"),
];

const timeline = (...items: TimelineItemView[]) => (
  <TimelineBoard
    initial={{
      items,
      olderCursor: null,
      newerCursor: null,
      target: null,
      pivotId: null,
    }}
    search={{}}
  />
);
const trash = (...items: TrashItemView[]) => (
  <TrashBoard
    initial={{
      items,
      totalCount: items.length,
      retentionDays: 30,
      page: 1,
      limit: 100,
    }}
  />
);
const topics = (...known: TopicView[]) => (
  <TopicList
    initial={{ topics: known.map((one) => ({ ...one, documents: [] })) }}
  />
);
const detail = (name: string, version = 0) => (
  <TopicDetail
    detail={{
      topic: topic("t1", name, version),
      documents: [],
      relatedMemos: [],
      lastUpdate: null,
    }}
  />
);

const press = async (name: string) =>
  fireEvent.click(
    (await screen.findAllByRole("button", { name }))[0] as HTMLElement,
  );
const pressIn = async (dialog: string, name: string) =>
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: dialog })).getByRole(
      "button",
      { name },
    ),
  );
const type = async (label: string, value: string) =>
  fireEvent.change(await screen.findByLabelText(label), { target: { value } });
const sees = (text: string) => screen.queryAllByText(text).length > 0;

type Case = Readonly<{
  name: string;
  path: string;
  before: () => ReactNode;
  /** What the server has once the change is made. */
  after: () => ReactNode;
  make: () => Promise<void>;
  answer: unknown;
  /** Whether the screen is there, as the change left it or as it was. */
  shows: (which: "made" | "undone") => boolean;
}>;

/** `stays` is on the screen all along, `gone` only while the change is not. */
const without =
  (stays: string, gone: string): Case["shows"] =>
  (which) =>
    which === "undone" ? sees(gone) : sees(stays) && !sees(gone);
const became =
  (was: string, is: string): Case["shows"] =>
  (which) =>
    sees(which === "undone" ? was : is);

const CASES: Case[] = [
  {
    name: "a memo deleted on the timeline",
    path: "/",
    before: () => timeline(memo("m1", "残るメモ"), memo("m2", "消えるメモ")),
    after: () => timeline(memo("m1", "残るメモ")),
    make: async () => {
      const row = (await screen.findByText("消えるメモ")).closest("article");
      fireEvent.click(
        within(row as HTMLElement).getByRole("button", { name: "メモの操作" }),
      );
      await pressIn("メモの操作", "削除");
      await press("ゴミ箱に移動");
    },
    answer: { deleted: true },
    shows: without("残るメモ", "消えるメモ"),
  },
  {
    name: "a memo edited on the timeline",
    path: "/",
    before: () => timeline(memo("m1", "もとの文")),
    after: () => timeline(memo("m1", "直した文", 2)),
    make: async () => {
      await press("メモの操作");
      await pressIn("メモの操作", "編集");
      await type("メモの本文", "直した文");
      await press("保存");
    },
    answer: {
      result: "saved",
      memo: memo("m1", "直した文", 2),
      conflict: null,
    },
    shows: became("もとの文", "直した文"),
  },
  {
    name: "an item erased from the trash",
    path: "/trash",
    before: () => trash(trashed("m1", "残る項目"), trashed("m2", "消える項目")),
    after: () => trash(trashed("m1", "残る項目")),
    make: async () => {
      await press("消える項目 を完全に削除");
      await press("完全に削除");
    },
    answer: { deleted: true },
    shows: without("残る項目", "消える項目"),
  },
  {
    name: "a trash that was emptied",
    path: "/trash",
    before: () => trash(trashed("m1", "消える項目")),
    after: () => trash(),
    make: async () => {
      await press("空にする");
      await press("完全に削除");
    },
    answer: { deletedCount: 1, failedCount: 0 },
    shows: without("ゴミ箱は空です", "消える項目"),
  },
  {
    name: "a topic deleted from the list",
    path: "/topics",
    before: () => topics(topic("t1", "残る題"), topic("t2", "消える題")),
    after: () => topics(topic("t1", "残る題")),
    make: async () => {
      fireEvent.contextMenu(
        await screen.findByRole("link", { name: /^消える題/ }),
      );
      await press("トピックを削除");
      await press("ゴミ箱に移動");
    },
    answer: { topicId: "t2", trashedDocumentIds: [] },
    shows: without("残る題", "消える題"),
  },
  {
    name: "a topic made in the list",
    path: "/topics",
    before: () => topics(topic("t1", "残る題")),
    after: () => topics(topic("t1", "残る題"), topic("t2", "新しい題")),
    make: async () => {
      await screen.findByText("残る題");
      await press("新規トピック");
      await type("トピック名", "新しい題");
      await press("作成する");
    },
    answer: topic("t2", "新しい題"),
    shows: (which) => sees("残る題") && sees("新しい題") === (which === "made"),
  },
  {
    name: "a topic renamed on its page",
    path: "/topics/t1",
    before: () => detail("もとの題"),
    after: () => detail("直した題", 1),
    make: async () => {
      await screen.findAllByText("もとの題");
      await press("編集");
      await type("トピック名", "直した題");
      await press("保存");
    },
    answer: topic("t1", "直した題", 1),
    shows: became("もとの題", "直した題"),
  },
  {
    name: "a login method unlinked",
    path: "/settings/login-methods",
    before: () => credentials(CREDENTIALS),
    after: () => credentials(CREDENTIALS.slice(0, 1)),
    make: async () => {
      await press("Google の連携を解除");
      await pressIn("Google 連携を解除しますか？", "解除する");
    },
    answer: { credentialId: "c2" },
    shows: without("メールアドレス", "Google"),
  },
  {
    name: "a connection revoked",
    path: "/settings/ai-clients",
    before: () => <AiConnectionsList connections={CONNECTIONS} mcpUrl="" />,
    after: () => (
      <AiConnectionsList connections={CONNECTIONS.slice(0, 1)} mcpUrl="" />
    ),
    make: async () => {
      await press("消える接続 の接続を解除");
      await press("解除する");
    },
    answer: { connectionId: "a2" },
    shows: without("残る接続", "消える接続"),
  },
  {
    name: "every connection revoked",
    path: "/password-reset/done",
    before: () => <AiConnectionsPanel connections={CONNECTIONS} />,
    after: () => <AiConnectionsPanel connections={[]} />,
    make: async () => {
      await press("すべての接続を解除");
      await pressIn("AIとの接続をすべて解除しますか？", "すべての接続を解除");
    },
    answer: { revokedCount: 2, failedCount: 0 },
    shows: without("有効な接続はありません。", "消える接続"),
  },
  {
    name: "a retention period saved",
    path: "/settings/retention",
    before: () => <RetentionForm retentionDays={30} />,
    after: () => <RetentionForm retentionDays={7} />,
    make: async () => {
      await type("ゴミ箱の保持期間（日）", "7");
      await press("保存");
    },
    answer: { retentionDays: 7 },
    shows: (which) =>
      screen.queryByDisplayValue(which === "made" ? "7" : "30") !== null,
  },
];

function credentials(list: CredentialView[]) {
  return (
    <CredentialList
      credentials={list}
      email="a@example.com"
      settings={{ linkProviders: [], passwordEntry: false }}
    />
  );
}

/** The screen in between, by the name it streams its content with. */
const ELSEWHERE = "Password";

let load: (feed: Feed) => Promise<ReactNode>;

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  serve(async (feed) => {
    const content =
      feed === ELSEWHERE ? Promise.resolve(<p>別の画面</p>) : load(feed);
    content.catch(() => {});
    return { [feed]: content, RecentDocuments: Promise.resolve(null) };
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function held() {
  let release = () => {};
  const until = new Promise<void>((done) => {
    release = done;
  });
  return { until, release };
}
const pause = () => act(() => new Promise((done) => setTimeout(done, 50)));
const go = (router: Router, to: string) =>
  act(async () => router.navigate({ to } as never));
const leave = async (router: Router) => {
  await go(router, "/settings/password");
  await screen.findByText("別の画面");
};
const failing = () => Promise.reject(new TypeError("Failed to fetch"));
const notice = () => screen.findByText(/^最新の内容を読み込めませんでした。/);

/** Draws the screen as it was before the change, which `answer` then answers. */
async function drawn(of: Case, answer = async () => of.answer) {
  load = async () => of.before();
  mocks.change = answer;
  mocks.saveMemo = answer;
  const router = await open(of.path);
  await waitFor(() => expect(of.shows("undone")).toBe(true));
  return router;
}
const isMade = (of: Case) => waitFor(() => expect(of.shows("made")).toBe(true));

describe.each(CASES)("$name", (of) => {
  it.each(["before", "after"])(
    "is still made on the way back while its reload is on its way, with an older one that comes %s it",
    async (order) => {
      const router = await drawn(of);
      const older = held();
      load = () => older.until.then(of.before);
      void router.invalidate();
      await pause();
      const newer = held();
      load = () => newer.until.then(of.after);
      await of.make();
      await isMade(of);
      await leave(router);
      expect(of.shows("made")).toBe(false);
      await go(router, of.path);
      await isMade(of);
      for (const one of order === "before" ? [older, newer] : [newer, older]) {
        await act(async () => one.release());
        await pause();
        expect(of.shows("made")).toBe(true);
      }
    },
  );

  it("is still made when its reload fails after the way back", async () => {
    const router = await drawn(of);
    const slow = held();
    load = () => slow.until.then(failing);
    await of.make();
    await isMade(of);
    await leave(router);
    await go(router, of.path);
    await isMade(of);
    await act(async () => slow.release());
    await notice();
    expect(of.shows("made")).toBe(true);
  });

  it("does not come undone on the way back after its reload has failed", async () => {
    const router = await drawn(of);
    load = failing;
    await of.make();
    await notice();
    expect(of.shows("made")).toBe(true);
    await leave(router);
    const next = held();
    load = () => next.until.then(of.after);
    await go(router, of.path);
    await pause();
    expect(of.shows("undone")).toBe(false);
    await act(async () => next.release());
    await isMade(of);
  });

  it("is made on the way back when it was confirmed after the screen was left", async () => {
    const sent = held();
    const router = await drawn(of, () => sent.until.then(() => of.answer));
    await of.make();
    await pause();
    await leave(router);
    await act(async () => sent.release());
    await pause();
    const next = held();
    load = () => next.until.then(of.after);
    await go(router, of.path);
    await isMade(of);
    await act(async () => next.release());
    await pause();
    expect(of.shows("made")).toBe(true);
  });
});

it("gives way to a list read since: what came back is there", async () => {
  const [of] = CASES as [Case];
  const router = await drawn(of);
  load = async () => of.after();
  await of.make();
  await isMade(of);
  await leave(router);
  await pause();
  load = async () => of.before();
  await act(async () => router.invalidate());
  await go(router, of.path);
  await waitFor(() => expect(of.shows("undone")).toBe(true));
});

it("does not keep a topic at the top that was made on an earlier visit", async () => {
  const made = CASES.find(
    ({ name }) => name === "a topic made in the list",
  ) as Case;
  const names = () =>
    within(screen.getByRole("region", { name: "進行中" }))
      .getAllByRole("link")
      .map((link) => link.textContent?.match(/残る題|新しい題/)?.[0]);
  const router = await drawn(made);
  load = async () => made.after();
  await made.make();
  await isMade(made);
  await pause();
  expect(names()).toEqual(["新しい題", "残る題"]);
  await leave(router);
  await go(router, made.path);
  await isMade(made);
  await waitFor(() => expect(names()).toEqual(["残る題", "新しい題"]));
});
