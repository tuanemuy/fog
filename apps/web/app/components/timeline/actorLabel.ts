import type { ActorView } from "@repo/core/application/memo/view";

/** The user reads as 「あなた」; an AI client by its name. */
export function actorLabel(actor: ActorView): string {
  return actor.kind === "user" ? "あなた" : actor.clientName;
}
