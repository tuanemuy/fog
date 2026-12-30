import {
  fromBase64Url,
  toBase64Url,
} from "@repo/core/adapters/webcrypto/encoding";
import { ValidationError } from "@repo/core/application/errors";

/** The `(timestamp, id)` a keyset page continues from. */
export type KeysetPosition = Readonly<{ p: number; i: string }>;

/** base64url JSON; the caller brands it. */
export function encodeKeysetCursor(position: KeysetPosition): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(position)));
}

/** An undecodable cursor is the caller's bad input: `ValidationError`. */
export function decodeKeysetCursor(
  cursor: string,
  label: string,
): KeysetPosition {
  try {
    const parsed = JSON.parse(
      new TextDecoder().decode(fromBase64Url(cursor)),
    ) as Partial<KeysetPosition>;
    if (
      typeof parsed.p === "number" &&
      Number.isFinite(parsed.p) &&
      typeof parsed.i === "string" &&
      parsed.i.length > 0
    ) {
      return { p: parsed.p, i: parsed.i };
    }
  } catch {
    // fall through to the single rejection below
  }
  throw new ValidationError("INVALID_CURSOR", `The ${label} cursor is invalid`);
}
