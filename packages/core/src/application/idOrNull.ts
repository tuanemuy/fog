import { isBusinessRuleError } from "@repo/core/domain/error";

/** An id no value object accepts names nothing, so the caller answers what it answers for a missing one. */
export function idOrNull<T>(create: (raw: string) => T, raw: string): T | null {
  try {
    return create(raw);
  } catch (error) {
    if (isBusinessRuleError(error)) return null;
    throw error;
  }
}
