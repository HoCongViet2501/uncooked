import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomePage } from "./HomePage";

describe("web home page", () => {
  it("HomePage renders the app name", () => {
    expect(renderToString(<HomePage />)).toContain("Uncooked");
  });
});
