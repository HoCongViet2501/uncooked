const SIGNATURES: { type: string; at: number; bytes: number[] }[] = [
  { type: "image/jpeg", at: 0, bytes: [0xff, 0xd8, 0xff] },
  { type: "image/png", at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  // "RIFF", four bytes of length, "WEBP".
  { type: "image/webp", at: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
];

/** The type by the first bytes, whatever the file calls itself; null for anything else. */
export const imageType = (data: Uint8Array): string | null =>
  SIGNATURES.find((s) => s.bytes.every((b, i) => data[s.at + i] === b))?.type ?? null;
