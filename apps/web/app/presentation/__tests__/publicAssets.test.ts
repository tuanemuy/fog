import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { content } from "@repo/core/config";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

type Rgb = readonly [number, number, number];
type Pixel = Readonly<{ x: number; y: number; rgb: Rgb; alpha: number }>;
type Image = Readonly<{
  width: number;
  height: number;
  pixels: readonly Pixel[];
}>;

type ManifestIcon = Readonly<{
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}>;

const INK: Rgb = [0x19, 0x1a, 0x1d];

const publicPath = (path: string) =>
  fileURLToPath(new URL(`../../../public/${path}`, import.meta.url));

async function readImage(path: string): Promise<Image> {
  const { data, info } = await sharp(publicPath(path))
    .toColourspace("srgb")
    .ensureAlpha()
    .raw({ depth: "uchar" })
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const pixels = Array.from({ length: width * height }, (_, i): Pixel => {
    const channel = (n: number) => data.readUInt8(i * channels + n);
    return {
      x: i % width,
      y: Math.floor(i / width),
      rgb: [channel(0), channel(1), channel(2)],
      alpha: channel(3),
    };
  });
  return { width, height, pixels };
}

function parseHex(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function distance(a: Rgb, b: Rgb): number {
  return Math.max(
    Math.abs(a[0] - b[0]),
    Math.abs(a[1] - b[1]),
    Math.abs(a[2] - b[2]),
  );
}

function chunkTypes(png: Buffer): string[] {
  const types: string[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    types.push(png.toString("latin1", at + 4, at + 8));
  }
  return types;
}

/** The box the logo and the wordmark are drawn in. */
const LOCKUP = { left: 389, top: 250, right: 828, bottom: 393 } as const;

const inLockup = ({ x, y }: Pixel) =>
  x >= LOCKUP.left &&
  x <= LOCKUP.right &&
  y >= LOCKUP.top &&
  y <= LOCKUP.bottom;

describe("og-image.png", async () => {
  const image = await readImage("og-image.png");

  it("is 1200x630 and opaque", () => {
    expect([image.width, image.height]).toEqual([1200, 630]);
    expect(image.pixels.some(({ alpha }) => alpha !== 255)).toBe(false);
  });

  // Any other chunk can change how a browser draws the pixels (`gAMA`, `cHRM`,
  // `cICP`, `eXIf`, …), and `sharp` does not apply them all.
  it("carries the pixels and nothing that reinterprets them", () => {
    const png = readFileSync(publicPath("og-image.png"));
    expect(["IHDR", "PLTE", "IDAT", "IEND"]).toEqual(
      expect.arrayContaining(chunkTypes(png)),
    );
  });

  it("is the site's ground colour everywhere around the lockup", () => {
    const ground = parseHex(content.themeColor);
    const strays = image.pixels.filter(
      (pixel) => !inLockup(pixel) && distance(pixel.rgb, ground) !== 0,
    );
    expect(strays.slice(0, 5)).toEqual([]);
  });

  // The digest is of the decoded colours, so saving the image in another
  // lossless form keeps it; a redrawn lockup or another ground needs a new one.
  it("holds the lockup as it was drawn", () => {
    const colours = image.pixels.filter(inLockup).flatMap(({ rgb }) => rgb);
    expect(
      createHash("sha256").update(Uint8Array.from(colours)).digest("hex"),
    ).toBe("6580bcc472efb15325dea861cef65cbf4f10298c37710041999c9f02fe6619ff");
  });
});

describe("site.webmanifest icons", () => {
  const manifestUrl = "https://fog.test/site.webmanifest";
  const { icons } = JSON.parse(
    readFileSync(publicPath("site.webmanifest"), "utf8"),
  ) as { icons: readonly ManifestIcon[] };
  // As a browser reads them: `src` is resolved against the manifest's URL, and
  // `purpose` is a space-separated list that is `any` where it is left out.
  const offered = icons.flatMap(({ src, sizes, type, purpose = "any" }) =>
    purpose.split(" ").map((use) => ({
      use,
      url: new URL(src, manifestUrl).href,
      sizes,
      type,
    })),
  );

  it("offers both icons as they are and for masking", () => {
    const small = {
      url: "https://fog.test/icon-192.png",
      sizes: "192x192",
      type: "image/png",
    };
    const large = {
      url: "https://fog.test/icon-512.png",
      sizes: "512x512",
      type: "image/png",
    };
    expect(offered).toHaveLength(4);
    expect(offered).toEqual(
      expect.arrayContaining([
        { use: "any", ...small },
        { use: "any", ...large },
        { use: "maskable", ...small },
        { use: "maskable", ...large },
      ]),
    );
  });
});

describe.each([
  ["icon-192.png", 192],
  ["icon-512.png", 512],
])("%s", (path, size) => {
  it(`is a PNG of ${size}x${size}`, async () => {
    const { width, height, format } = await sharp(publicPath(path)).metadata();
    expect({ width, height, format }).toEqual({
      width: size,
      height: size,
      format: "png",
    });
  });

  // https://www.w3.org/TR/appmanifest/#icon-masks — a mask may cut anything
  // outside the centred circle whose radius is 2/5 of the icon.
  it("survives any mask", async () => {
    const { width, pixels } = await readImage(path);
    const centre = (width - 1) / 2;
    const logo = pixels.filter(({ rgb }) => distance(rgb, INK) > 4);
    expect(pixels.some(({ alpha }) => alpha !== 255)).toBe(false);
    expect(
      logo.some(({ x, y }) => Math.hypot(x - centre, y - centre) > width * 0.4),
    ).toBe(false);
    expect(logo.length).toBeGreaterThan(0);
  });
});
