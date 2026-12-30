import { createMiddleware } from "@tanstack/react-start";

/**
 * Rejects what a server function promised and did not bring, once the
 * connection is lost while its answer streams in.
 *
 * A promise in an answer is settled by a later piece of it.
 * `@tanstack/start-client-core` 1.168.2 only logs the loss of the connection
 * (`processFramedResponse`), so a promise whose piece did not come waits for
 * good: a skeleton stays, or a reload never ends. What came before the loss
 * stands, and a tree still on its way fails by itself when it is drawn.
 *
 * It looks at the answer's own fields, which is where the loaders have theirs.
 */
export const cutAnswerMiddleware = createMiddleware({
  type: "function",
}).client(async ({ next }) => {
  let onCut: (error: unknown) => void = () => {};
  const cut = new Promise<never>((_, reject) => {
    onCut = reject;
  });
  // An answer without promises leaves nobody to tell.
  cut.catch(() => {});
  const answered = await next({
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      response.clone().body?.pipeTo(new WritableStream()).catch(onCut);
      return response;
    },
  });
  const { result } = answered as { result?: unknown };
  if (typeof result !== "object" || result === null) return answered;
  const promised = Object.entries(result).filter(
    (field): field is [string, Promise<unknown>] => field[1] instanceof Promise,
  );
  if (promised.length === 0) return answered;
  return {
    ...answered,
    result: {
      ...result,
      ...Object.fromEntries(
        promised.map(([key, promise]) => [key, Promise.race([promise, cut])]),
      ),
    },
  };
});
