import { afterEach, describe, expect, it, vi } from "vitest";
import { cutAnswerMiddleware } from "@/presentation/cutAnswerMiddleware";
import { startInstance } from "@/start";

type Next = (
  options: Readonly<{ fetch: typeof fetch }>,
) => Promise<Readonly<{ result: unknown }>>;

const run = cutAnswerMiddleware.options.client as unknown as (
  options: Readonly<{ next: Next }>,
) => Promise<Readonly<{ result: unknown }>>;

/** An answer whose body the test ends, or cuts. */
function streaming() {
  let body: ReadableStreamDefaultController<Uint8Array> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start: (controller) => {
      body = controller;
    },
  });
  vi.stubGlobal("fetch", async () => new Response(stream));
  return {
    end: () => body?.close(),
    cut: (error: Error) => body?.error(error),
  };
}

const answering =
  (result: unknown): Next =>
  async ({ fetch }) => {
    await fetch("/_serverFn/x");
    return { result };
  };

const pending = () => new Promise<never>(() => {});
const lost = new TypeError("network error");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cutAnswerMiddleware", () => {
  it("rejects a promise that was still on its way when the connection was lost", async () => {
    const connection = streaming();
    const { result } = await run({
      next: answering({ List: pending(), Side: pending() }),
    });
    connection.cut(lost);
    const { List, Side } = result as Record<string, Promise<unknown>>;
    await expect(List).rejects.toBe(lost);
    await expect(Side).rejects.toBe(lost);
  });

  it("keeps what came before the connection was lost", async () => {
    const connection = streaming();
    const { result } = await run({
      next: answering({ List: Promise.resolve("list"), Side: pending() }),
    });
    const { List, Side } = result as Record<string, Promise<unknown>>;
    await expect(List).resolves.toBe("list");
    connection.cut(lost);
    await expect(Side).rejects.toBe(lost);
    await expect(List).resolves.toBe("list");
  });

  it("leaves a promise alone when the answer came to its end", async () => {
    const connection = streaming();
    let settle = (_value: string) => {};
    const List = new Promise<string>((resolve) => {
      settle = resolve;
    });
    const { result } = await run({ next: answering({ List, loadId: 1 }) });
    connection.end();
    settle("list");
    expect((result as { loadId: number }).loadId).toBe(1);
    await expect((result as { List: unknown }).List).resolves.toBe("list");
  });

  it("passes on what holds no promise as it is", async () => {
    const result = { authenticated: true };
    streaming();
    expect((await run({ next: answering(result) })).result).toBe(result);
    streaming();
    expect((await run({ next: answering(null) })).result).toBeNull();
  });

  it("stands before every server function", async () => {
    const { functionMiddleware } = await startInstance.getOptions();
    expect(functionMiddleware).toContain(cutAnswerMiddleware);
  });
});
