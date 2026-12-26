import { APP_NAME } from "@repo/config";

/** No characters that are easy to mix up when copied by hand. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const LENGTH = 10;

/** A random number in [0, 1), for picking and shuffling. */
export function randomUnit(): number {
  return (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32;
}

/** Random code for the LeetCode About Me (ONB-06). */
export function newOwnershipCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(LENGTH));
  const random = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${APP_NAME.toLowerCase()}-${random}`;
}
