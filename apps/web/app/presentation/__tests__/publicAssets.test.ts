import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { content } from "@repo/core/config";
import { describe, expect, it } from "vitest";

type Pixel = Readonly<{ rgb: string; alpha: number }>;
type Image = Readonly<{
  width: number;
  height: number;
  at: (x: number, y: number) => Pixel;
}>;

type ManifestIcon = Readonly<{
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}>;

const publicFile = (path: string) =>
  readFileSync(new URL(`../../../public/${path}`, import.meta.url));

function paeth(a: number, b: number, c: number): number {
  const pa = Math.abs(b - c);
  const pb = Math.abs(a - c);
  const pc = Math.abs(a + b - 2 * c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

// Reads the one PNG form `public/` holds: 16 bits a channel, RGB or RGBA,
// not interlaced. A channel is reported by its high byte.
function decodePng(png: Buffer): Image {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const [depth, colorType, , , interlace] = png.subarray(24, 29);
  if (depth !== 16 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG: ${depth}/${colorType}/${interlace}`);
  }

  const idat: Buffer[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") {
      idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const raw = inflateSync(Buffer.concat(idat));

  const bpp = colorType === 6 ? 8 : 6;
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw.readUInt8(y * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const at = y * stride + i;
      const left = i >= bpp ? out.readUInt8(at - bpp) : 0;
      const up = y > 0 ? out.readUInt8(at - stride) : 0;
      const upLeft = i >= bpp && y > 0 ? out.readUInt8(at - stride - bpp) : 0;
      const predicted = [
        0,
        left,
        up,
        (left + up) >> 1,
        paeth(left, up, upLeft),
      ][filter];
      if (predicted === undefined) throw new Error(`PNG filter ${filter}`);
      out[at] = raw.readUInt8(y * (stride + 1) + 1 + i) + predicted;
    }
  }

  return {
    width,
    height,
    at: (x, y) => {
      const at = y * stride + x * bpp;
      const channel = (n: number) => out.readUInt8(at + n * 2);
      const rgb = [0, 1, 2]
        .map((n) => channel(n).toString(16).padStart(2, "0"))
        .join("");
      return { rgb: `#${rgb}`, alpha: colorType === 6 ? channel(3) : 255 };
    },
  };
}

function* coordinates({ width, height }: Image) {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) yield { x, y };
  }
}

describe("og-image.png", () => {
  const image = decodePng(publicFile("og-image.png"));

  it("is 1200x630", () => {
    expect([image.width, image.height]).toEqual([1200, 630]);
  });

  it("is drawn on the site's ground colour", () => {
    const border = new Set<string>();
    for (const { x, y } of coordinates(image)) {
      if (x === 0 || y === 0 || x === 1199 || y === 629) {
        border.add(image.at(x, y).rgb);
      }
    }
    expect([...border]).toEqual([content.themeColor]);
  });
});

describe("site.webmanifest icons", () => {
  const { icons } = JSON.parse(
    publicFile("site.webmanifest").toString("utf8"),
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

  it.each(icons)("$src is $sizes", ({ src, sizes }) => {
    const { width, height } = decodePng(publicFile(src));
    expect(`${width}x${height}`).toBe(sizes);
  });

  // https://www.w3.org/TR/appmanifest/#icon-masks — a mask may cut anything
  // outside the centred circle whose radius is 2/5 of the icon.
  it.each(maskable)("$src ($sizes) survives any mask", ({ src }) => {
    const image = decodePng(publicFile(src));
    const centre = (image.width - 1) / 2;
    const safe = image.width * 0.4;
    const ground = Number.parseInt(image.at(0, 0).rgb.slice(1), 16);
    const isGround = (rgb: string) => {
      const value = Number.parseInt(rgb.slice(1), 16);
      return [16, 8, 0].every(
        (shift) =>
          Math.abs(((value >> shift) & 255) - ((ground >> shift) & 255)) <= 4,
      );
    };
    const transparent: string[] = [];
    const cut: string[] = [];
    let logoPixels = 0;
    for (const { x, y } of coordinates(image)) {
      const { rgb, alpha } = image.at(x, y);
      if (alpha !== 255) transparent.push(`${x},${y}`);
      if (isGround(rgb)) continue;
      logoPixels++;
      if (Math.hypot(x - centre, y - centre) > safe) cut.push(`${x},${y}`);
    }
    expect(transparent).toEqual([]);
    expect(cut).toEqual([]);
    expect(logoPixels).toBeGreaterThan(0);
  });
});
