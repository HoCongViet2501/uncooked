import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("extension popup", () => {
  it("popup renders the app name", () => {
    expect(renderToString(<App />)).toContain("Uncooked");
  });
});
