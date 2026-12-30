import type {
  ExpectedVersion,
  Versioned,
} from "@repo/core/domain/common/transactionalRepository";
import type { BotSettings } from "../entity";

/**
 * The one `BotSettings` of the User Data DO. No `findById`: the DO was
 * selected by `userId`, so `save` conditions on `version` alone.
 */
export interface BotSettingsRepository {
  /** Only after `find` answered `null` in the same unit of work. */
  insert(settings: BotSettings): void;
  save(
    settings: BotSettings,
    expectedVersion: ExpectedVersion<BotSettings>,
  ): void;
  /** `null` until the first change; the caller reads `BotSettings.initial` then. */
  find(): Versioned<BotSettings> | null;
}
