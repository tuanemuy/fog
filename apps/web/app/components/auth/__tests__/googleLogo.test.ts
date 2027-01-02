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

  it("is square, four pixels to each of the 20 it is drawn at", () => {
    expect([info.width, info.height]).toEqual([80, 80]);
  });

  // Google allows no redrawn, recoloured or outdated "G". The digest is of the
  // decoded pixels of `signin-assets.zip` from Google's branding guidelines:
  // `Android + Web/PNG @4x/Light`, the square button with text, the 80x80 at
  // (48, 40).
  it("holds the logo as Google distributes it", () => {
    expect(createHash("sha256").update(data).digest("hex")).toBe(
      "982a792d0da99607374c6feff79c6e3a9fece80b1b5b0dccd3cc22a8560bc39a",
    );
  });
});
