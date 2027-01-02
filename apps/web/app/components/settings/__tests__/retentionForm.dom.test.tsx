import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/components/__tests__/renderWithRouter";
import {
  expectSessionEnded,
  sessionEnded,
} from "@/components/__tests__/sessionEnded";
import { toastsShown, withToasts } from "@/components/__tests__/toastFrame";
import {
  RETENTION_SAVED_MESSAGE,
  RetentionForm,
  RULE_MESSAGE,
} from "@/components/settings/RetentionForm";
import { AppServerError } from "@/presentation/errorResponse";

const mocks = vi.hoisted(() => ({
  changeTrashRetentionDaysFn:
    vi.fn<(input: { data: unknown }) => Promise<unknown>>(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/components/settings/actions", () => ({
  changeTrashRetentionDaysFn: mocks.changeTrashRetentionDaysFn,
}));

afterEach(() => {
  vi.resetAllMocks();
});

const drawForm = () =>
  renderWithRouter(withToasts(<RetentionForm retentionDays={30} />), {
    path: "/settings/retention",
  });

const form = () => screen.getByRole("form", { name: "ゴミ箱の保持期間" });
const input = () =>
  screen.getByLabelText("ゴミ箱の保持期間（日）") as HTMLInputElement;
const save = () =>
  screen.getByRole("button", { name: /^保存/ }) as HTMLButtonElement;
const type = (value: string) =>
  fireEvent.change(input(), { target: { value } });

describe("RetentionForm", () => {
  it("shows the current value, and that a change reaches what is already in the trash", async () => {
    await drawForm();
    expect(input().value).toBe("30");
    expect(input().getAttribute("aria-invalid")).toBeNull();
    expect(
      screen.getByText(
        "変更後の保持期間は、すでにゴミ箱にある項目にも適用されます。",
      ),
    ).toBeTruthy();
    expect(save().disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("saves a new value, read-only and 「保存中…」 while it runs, then says so in a toast", async () => {
    let settle!: (value: unknown) => void;
    mocks.changeTrashRetentionDaysFn.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const { router } = await drawForm();
    const invalidate = vi.spyOn(router, "invalidate");
    type("7");
    fireEvent.submit(form());
    // A second submit before the first is answered sends nothing.
    fireEvent.submit(form());
    await waitFor(() => expect(save().textContent).toBe("保存中…"));
    expect(save().disabled).toBe(true);
    expect(input().readOnly).toBe(true);
    expect(toastsShown()).toEqual([]);
    settle({ retentionDays: 7 });
    // The toast is raised before the form leaves its saving state, so
    // waiting on that waits on both.
    await waitFor(() => expect(save().textContent).toBe("保存"));
    expect(toastsShown()).toEqual([RETENTION_SAVED_MESSAGE]);
    expect(RETENTION_SAVED_MESSAGE).toBe("保持期間を変更しました");
    expect(input().readOnly).toBe(false);
    expect(input().value).toBe("7");
    expect(mocks.changeTrashRetentionDaysFn.mock.calls).toEqual([
      [{ data: { retentionDays: 7 } }],
    ]);
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // spec/pages/index.md P-13: out of range, the field says so and the
  // button cannot be pressed.
  it.each([
    ["0", "1以上の日数を入力してください"],
    ["-3", "1以上の日数を入力してください"],
    ["2.5", "1以上の日数を入力してください"],
    ["", "1以上の日数を入力してください"],
    ["36501", "36,500日以下で入力してください"],
  ])("refuses 「%s」 under the field as it is typed", async (bad, wording) => {
    await drawForm();
    type(bad);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe(wording);
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(input().getAttribute("aria-describedby")).toBe(alert.id);
    expect(save().disabled).toBe(true);
    fireEvent.submit(form());
    expect(input().value).toBe(bad);
    expect(mocks.changeTrashRetentionDaysFn).not.toHaveBeenCalled();
    type("30");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(save().disabled).toBe(false);
  });

  it.each(["1", "36500"])("takes %s, the edge of the range", async (edge) => {
    mocks.changeTrashRetentionDaysFn.mockResolvedValue({
      retentionDays: Number(edge),
    });
    await drawForm();
    type(edge);
    fireEvent.click(save());
    await waitFor(() =>
      expect(toastsShown()).toEqual([RETENTION_SAVED_MESSAGE]),
    );
    expect(mocks.changeTrashRetentionDaysFn).toHaveBeenCalledWith({
      data: { retentionDays: Number(edge) },
    });
  });

  it.each([
    [
      "the domain's",
      {
        kind: "business",
        code: "INVALID_TRASH_RETENTION_DAYS",
        message: "x",
      },
    ],
    [
      "the transport's",
      {
        kind: "validation",
        code: "INVALID_INPUT",
        message: "Invalid input",
        fieldErrors: { retentionDays: ["Too small"] },
      },
    ],
  ] as const)(
    "names the rule on %s refusal of the value, until it is changed",
    async (_label, error) => {
      mocks.changeTrashRetentionDaysFn.mockRejectedValue(
        new AppServerError(error),
      );
      await drawForm();
      type("5");
      fireEvent.submit(form());
      expect((await screen.findByRole("alert")).textContent).toBe(RULE_MESSAGE);
      expect(input().value).toBe("5");
      expect(save().disabled).toBe(true);
      type("6");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(save().disabled).toBe(false);
      expect(toastsShown()).toEqual([]);
    },
  );

  it("keeps what was typed when the session has ended, and saves it after a login in another tab", async () => {
    mocks.changeTrashRetentionDaysFn
      .mockRejectedValueOnce(sessionEnded())
      .mockResolvedValueOnce({ retentionDays: 5 });
    await drawForm();
    type("5");
    fireEvent.submit(form());
    expectSessionEnded(await screen.findByRole("alert"));
    expect(input().value).toBe("5");
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.submit(form());
    await waitFor(() =>
      expect(toastsShown()).toEqual([RETENTION_SAVED_MESSAGE]),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps what was typed on a failed save and tries it again from the message", async () => {
    mocks.changeTrashRetentionDaysFn
      .mockRejectedValueOnce(
        new AppServerError({
          kind: "system",
          code: "DATABASE_ERROR",
          message: "x",
          retryable: true,
        }),
      )
      .mockResolvedValueOnce({ retentionDays: 5 });
    await drawForm();
    type("5");
    fireEvent.submit(form());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("保存できませんでした。再試行");
    expect(input().value).toBe("5");
    expect(input().getAttribute("aria-invalid")).toBeNull();
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.click(within(alert).getByRole("button", { name: "再試行" }));
    await waitFor(() =>
      expect(toastsShown()).toEqual([RETENTION_SAVED_MESSAGE]),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.changeTrashRetentionDaysFn).toHaveBeenCalledTimes(2);
  });
});
