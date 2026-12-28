import { describe, expect, it } from "vitest";
import { imageType } from "./image";
import { photo } from "./image.test-data";

describe("VER-04: what counts as a photo", () => {
  it("VER-04: JPEG, PNG and WebP with a readable size", () => {
    expect(imageType(photo.jpeg(800, 1000))).toBe("image/jpeg");
    expect(imageType(photo.png(800, 1000))).toBe("image/png");
    expect(imageType(photo.webp(800, 1000))).toBe("image/webp");
  });

  it("VER-04: a file that only starts like one is refused", () => {
    for (const file of [photo.jpeg(800, 1000), photo.png(800, 1000), photo.webp(800, 1000)]) {
      expect(imageType(file.slice(0, 3))).toBeNull();
      expect(imageType(file.slice(0, 20))).toBeNull();
      // Cut off: the end is missing.
      expect(imageType(file.slice(0, -4))).toBeNull();
    }
    const junk = new Uint8Array(5000).fill(7);
    junk.set([0xff, 0xd8, 0xff]);
    expect(imageType(junk)).toBeNull();
    expect(imageType(new Uint8Array())).toBeNull();
  });

  it("VER-04: nothing can be read in a tiny photo, and a huge one is a trap", () => {
    for (const make of [photo.jpeg, photo.png, photo.webp]) {
      expect(imageType(make(1, 1))).toBeNull();
      expect(imageType(make(16_000, 16_000))).toBeNull();
    }
  });
});
