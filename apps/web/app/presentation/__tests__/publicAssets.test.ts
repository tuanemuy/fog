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
const ACCENT: Rgb = [0xe8, 0x59, 0x0c];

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

/** How far `color` is from every colour an edge of `fg` over `bg` can take. */
function distanceFromBlend(color: Rgb, bg: Rgb, fg: Rgb): number {
  const d: Rgb = [fg[0] - bg[0], fg[1] - bg[1], fg[2] - bg[2]];
  const dot =
    (color[0] - bg[0]) * d[0] +
    (color[1] - bg[1]) * d[1] +
    (color[2] - bg[2]) * d[2];
  const share = Math.min(
    1,
    Math.max(0, dot / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)),
  );
  return distance(color, [
    bg[0] + share * d[0],
    bg[1] + share * d[1],
    bg[2] + share * d[2],
  ]);
}

/** `[left, top, right, bottom]` of the box around `pixels`. */
function bounds(pixels: readonly Pixel[]) {
  return pixels.reduce(
    ([left, top, right, bottom], { x, y }) => [
      Math.min(left, x),
      Math.min(top, y),
      Math.max(right, x),
      Math.max(bottom, y),
    ],
    [
      Number.POSITIVE_INFINITY,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ],
  );
}

describe("og-image.png", async () => {
  const image = await readImage("og-image.png");
  const ground = parseHex(content.themeColor);

  it("is 1200x630", () => {
    expect([image.width, image.height]).toEqual([1200, 630]);
  });

  it("draws the lockup and its dot in their places", () => {
    const drawn = image.pixels.filter(({ rgb }) => distance(rgb, ground) > 4);
    const dot = image.pixels.filter(({ rgb }) => distance(rgb, ACCENT) <= 4);
    expect(bounds(drawn)).toEqual([389, 250, 828, 393]);
    expect(bounds(dot)).toEqual([479, 261, 505, 287]);
  });

  it("holds the ground, the ink, the accent and their edges only", () => {
    const strays = image.pixels.filter(
      ({ rgb }) =>
        distanceFromBlend(rgb, ground, INK) > 2 &&
        distanceFromBlend(rgb, ground, ACCENT) > 2,
    );
    expect(strays.slice(0, 5)).toEqual([]);
  });
});

describe("site.webmanifest icons", () => {
  const { icons } = JSON.parse(
    readFileSync(publicPath("site.webmanifest"), "utf8"),
  ) as { icons: readonly ManifestIcon[] };
  const maskable = icons.filter((icon) => icon.purpose === "maskable");

  it("offers both sizes as they are and for masking", () => {
    const sizes = (list: readonly ManifestIcon[]) => list.map((i) => i.sizes);
    expect(sizes(icons.filter((icon) => icon.purpose === undefined))).toEqual([
      "192x192",
      "512x512",
    ]);
    expect(sizes(maskable)).toEqual(["192x192", "512x512"]);
  });

  it.each(icons)("$src is $sizes", async ({ src, sizes }) => {
    const { width, height } = await readImage(src);
    expect(`${width}x${height}`).toBe(sizes);
  });

  // https://www.w3.org/TR/appmanifest/#icon-masks — a mask may cut anything
  // outside the centred circle whose radius is 2/5 of the icon.
  it.each(maskable)("$src ($sizes) survives any mask", async ({ src }) => {
    const { width, pixels } = await readImage(src);
    const centre = (width - 1) / 2;
    const logo = pixels.filter(({ rgb }) => distance(rgb, INK) > 4);
    expect(pixels.some(({ alpha }) => alpha !== 255)).toBe(false);
    expect(
      logo.some(({ x, y }) => Math.hypot(x - centre, y - centre) > width * 0.4),
    ).toBe(false);
    expect(logo.length).toBeGreaterThan(0);
  });
});
