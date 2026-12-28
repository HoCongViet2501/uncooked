import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { EXTENSION_ID, EXTENSION_KEY } from "./extension";

it("EXT-01: the id the web app talks to belongs to the key of the manifest", () => {
  const hash = createHash("sha256").update(Buffer.from(EXTENSION_KEY, "base64")).digest("hex");
  const id = [...hash.slice(0, 32)].map((c) => String.fromCharCode(97 + Number.parseInt(c, 16)));
  expect(EXTENSION_ID).toBe(id.join(""));
});
