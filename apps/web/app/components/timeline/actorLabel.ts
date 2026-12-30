import type { ActorView } from "@repo/core/application/memo/view";
import { isBotClientName } from "@repo/core/domain/identity/valueObject";

/** The user reads as 「あなた」; an AI client by its name. */
export function actorLabel(actor: ActorView): string {
  return actor.kind === "user" ? "あなた" : actor.clientName;
}

/** Who the notice of a conflicting edit names: the bot is 「bot」 whatever model it ran. */
export function conflictActorLabel(actor: ActorView): string {
  return actor.kind === "aiClient" && isBotClientName(actor.clientName)
    ? "bot"
    : actorLabel(actor);
}
