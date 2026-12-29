import { describe, expect, it } from "vitest";
import { type TopicChange, withChanges } from "../changes";
import { topic } from "./fixtures";

const created = (id: string, at: number): TopicChange => ({
  kind: "created",
  at,
  topic: topic(id, id),
});
const edited = (id: string, name: string, at: number): TopicChange => ({
  kind: "edited",
  at,
  topic: topic(id, name, { version: 1 }),
});
const removed = (topicId: string, at: number): TopicChange => ({
  kind: "removed",
  at,
  topicId,
});
const names = (...args: Parameters<typeof withChanges>) =>
  withChanges(...args).map(({ name }) => name);

describe("withChanges", () => {
  const listed = [topic("a", "a"), topic("b", "b")];

  it("lays what a load began too early to read over its list", () => {
    const changes = [created("n", 11), edited("a", "a2", 12), removed("b", 13)];
    expect(names(listed, 10, changes)).toEqual(["n", "a2"]);
    expect(names(listed, 12, changes)).toEqual(["a"]);
  });

  it("takes the word of a load that began since, except for the order", () => {
    const changes = [created("n", 11), created("m", 12), removed("b", 13)];
    const later = [...listed, topic("m", "m"), topic("n", "n")];
    expect(names(later, 13, changes)).toEqual(["m", "n", "a", "b"]);
    expect(names(listed, 13, changes)).toEqual(["a", "b"]);
  });

  it("does not list what was made and then deleted, nor what only an edit names", () => {
    const changes = [created("n", 11), edited("n", "n2", 12), removed("n", 13)];
    expect(names(listed, 10, changes)).toEqual(["a", "b"]);
    expect(names(listed, 10, [edited("x", "x", 11)])).toEqual(["a", "b"]);
  });

  it("keeps the later version whichever side it is on", () => {
    const newer = [topic("a", "a3", { version: 2 })];
    expect(names(newer, 10, [edited("a", "a2", 12)])).toEqual(["a3"]);
  });
});
