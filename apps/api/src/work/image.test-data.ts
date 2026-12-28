// Small files with the structure of real photos, for tests.
const be = (n: number, bytes: number) =>
  Array.from({ length: bytes }, (_, i) => (n >> (8 * (bytes - 1 - i))) & 0xff);
const le = (n: number, bytes: number) => be(n, bytes).reverse();
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

export const photo = {
  jpeg: (width: number, height: number, padding = 4) =>
    new Uint8Array([
      ...[0xff, 0xd8],
      ...[0xff, 0xe0, 0, 4, 0, 0],
      ...[0xff, 0xc0, 0, 11, 8, ...be(height, 2), ...be(width, 2), 1, 1, 0x11, 0],
      ...[0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0],
      ...Array<number>(padding).fill(1),
      ...[0xff, 0xd9],
    ]),
  png: (width: number, height: number) =>
    new Uint8Array([
      ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      ...[...be(13, 4), ...ascii("IHDR"), ...be(width, 4), ...be(height, 4), 8, 2, 0, 0, 0],
      ...[0, 0, 0, 0],
      ...[...be(1, 4), ...ascii("IDAT"), 0, 0, 0, 0, 0],
      ...[...be(0, 4), ...ascii("IEND"), 0xae, 0x42, 0x60, 0x82],
    ]),
  webp: (width: number, height: number) => {
    const chunk = [...ascii("VP8X"), ...le(10, 4), 0, 0, 0, 0];
    const body = [...chunk, ...le(width - 1, 3), ...le(height - 1, 3)];
    return new Uint8Array([...ascii("RIFF"), ...le(body.length + 4, 4), ...ascii("WEBP"), ...body]);
  },
};
