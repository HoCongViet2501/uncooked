import { APP_NAME } from "@repo/config";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./pages.css";

export function mount(page: ReactNode) {
  // Nothing about the user inside somebody else's page.
  if (window.top !== window.self) return;
  const root = document.getElementById("root");
  if (!root) throw new Error("#root not found");
  document.title = APP_NAME;
  createRoot(root).render(<StrictMode>{page}</StrictMode>);
}
