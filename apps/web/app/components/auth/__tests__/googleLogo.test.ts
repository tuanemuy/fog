import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

const LOGO = fileURLToPath(
  new URL("../ProviderButton/google-g.png", import.meta.url),
);

describe("google-g.png", async () => {
  const { data, info } = await sharp(LOGO)
    .toColourspace("srgb")
    .ensureAlpha()
    .raw({ depth: "uchar" })
    .toBuffer({ resolveWithObject: true });

  it("is square, four pixels to each of the 20 it is drawn at, and clear around the G", () => {
    expect([info.width, info.height]).toEqual([80, 80]);
    const alphaAt = (x: number, y: number) =>
      data.readUInt8((y * info.width + x) * info.channels + 3);
    expect(
      [
        [0, 0],
        [79, 0],
        [0, 79],
        [79, 79],
      ].map(([x = 0, y = 0]) => alphaAt(x, y)),
    ).toEqual([0, 0, 0, 0]);
  });

  // Google allows no redrawn, recoloured or outdated "G". The digest is of the
  // decoded pixels; a new one needs a comparison with what Google distributes.
  it("holds the logo as Google distributes it", () => {
    expect(createHash("sha256").update(data).digest("hex")).toBe(
      "317dfd88a726867b7310908fee661524f02bbb4cb4fb1a428a0be12ac72234b8",
    );
  });
});
