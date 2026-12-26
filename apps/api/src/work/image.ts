type Size = { width: number; height: number };
/** Below this nothing can be read; above it decoding costs more memory than any page is worth. */
const MIN_SIDE = 200;
const MAX_SIDE = 8000;

const ascii = (d: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...d.subarray(at, at + length));
/** Big-endian; NaN past the end. */
const be = (d: Uint8Array, at: number, bytes: number) =>
  Array.from({ length: bytes }, (_, i) => d[at + i] ?? Number.NaN).reduce((n, b) => n * 256 + b, 0);
const le = (d: Uint8Array, at: number, bytes: number) =>
  be(d.slice(at, at + bytes).reverse(), 0, bytes);

/** Walks the segments up to the frame header, and wants the end marker (T.81). */
function jpegSize(d: Uint8Array): Size | null {
  if (be(d, 0, 2) !== 0xffd8) return null;
  let size: Size | null = null;
  for (let at = 2; at < d.length; at += 2 + be(d, at + 2, 2)) {
    const marker = d[at + 1] ?? 0;
    if (d[at] !== 0xff || !(be(d, at + 2, 2) >= 2)) return null;
    // C0 to CF are frame headers, except the tables C4 and CC and the reserved C8.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      size = { height: be(d, at + 5, 2), width: be(d, at + 7, 2) };
    if (marker === 0xda) {
      // The picture itself follows. Some phones add their own data after its end.
      let end = d.length - 2;
      while (end > at && be(d, end, 2) !== 0xffd9) end--;
      return end > at ? size : null;
    }
  }
  return null;
}

function pngSize(d: Uint8Array): Size | null {
  if (be(d, 0, 4) !== 0x89504e47 || be(d, 4, 4) !== 0x0d0a1a0a) return null;
  if (ascii(d, 12, 4) !== "IHDR" || ascii(d, d.length - 8, 4) !== "IEND") return null;
  return { width: be(d, 16, 4), height: be(d, 20, 4) };
}

function webpSize(d: Uint8Array): Size | null {
  if (ascii(d, 0, 4) !== "RIFF" || ascii(d, 8, 4) !== "WEBP") return null;
  if (le(d, 4, 4) + 8 !== d.length) return null;
  switch (ascii(d, 12, 4)) {
    case "VP8X":
      return { width: le(d, 24, 3) + 1, height: le(d, 27, 3) + 1 };
    case "VP8L": {
      const bits = le(d, 21, 4);
      return { width: (bits % 2 ** 14) + 1, height: (Math.floor(bits / 2 ** 14) % 2 ** 14) + 1 };
    }
    case "VP8 ":
      return { width: le(d, 26, 2) % 2 ** 14, height: le(d, 28, 2) % 2 ** 14 };
    default:
      return null;
  }
}

const FORMATS = { "image/jpeg": jpegSize, "image/png": pngSize, "image/webp": webpSize };

/**
 * The type by the content, whatever the file calls itself; null for anything that is not a whole
 * photo of a usable size (VER-04).
 */
export function imageType(data: Uint8Array): string | null {
  for (const [type, sizeOf] of Object.entries(FORMATS)) {
    const size = sizeOf(data);
    if (size === null) continue;
    const sides = [size.width, size.height];
    return sides.every((s) => s >= MIN_SIDE && s <= MAX_SIDE) ? type : null;
  }
  return null;
}
