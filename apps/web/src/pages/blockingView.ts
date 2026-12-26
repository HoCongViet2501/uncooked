import { buildBlocklist } from "@repo/core";
import { Hostname } from "@repo/playbooks";
import type { BlockingInput, BlockingView } from "../lib/api";
import { splitDomains } from "./sourcesView";

export type BlockingForm = {
  blockMode: BlockingInput["blockMode"];
  presets: string[];
  /** Text as typed; `blockingInput` reads the sites out of it. */
  custom: string;
  whitelist: string;
  /** The list on the server, and the fields as they were loaded, both for comparing. */
  saved: string;
  loaded: string;
};

/** "www.x.com" would leave x.com itself open, so the www goes. */
export const sites = (text: string) => [
  ...new Set(splitDomains(text).map((host) => host.replace(/^www\.(?=.+\.)/, ""))),
];

export function blockingInput(form: BlockingForm): BlockingInput {
  const { blockMode, presets } = form;
  return {
    blockMode,
    presets,
    custom: sites(form.custom),
    whitelist: blockMode === "whitelist" ? sites(form.whitelist) : [],
  };
}

const inputKey = (input: BlockingInput) =>
  JSON.stringify([
    input.blockMode,
    [...input.presets].sort(),
    [...input.custom].sort(),
    [...input.whitelist].sort(),
  ]);
const fieldsKey = ({
  blockMode,
  presets,
  custom,
  whitelist,
}: Omit<BlockingForm, "saved" | "loaded">) =>
  JSON.stringify([blockMode, presets, custom, whitelist]);

export function loadBlocking(view: BlockingView): BlockingForm {
  const fields = {
    blockMode: view.blockMode,
    presets: view.presets,
    custom: view.custom.join("\n"),
    whitelist: view.whitelist.join("\n"),
  };
  return { ...fields, saved: view.saved ? inputKey(view) : "", loaded: fieldsKey(fields) };
}

export const isBlockingChanged = (form: BlockingForm): boolean =>
  inputKey(blockingInput(form)) !== form.saved;

/** Follows the server like `syncForm` of the schedule: edits here are never dropped. */
export function syncBlocking(form: BlockingForm, view: BlockingView): BlockingForm {
  const server = loadBlocking(view);
  if (server.saved === form.saved) return form;
  const fields = fieldsKey(form);
  if (!isBlockingChanged({ ...form, saved: server.saved }))
    return { ...form, saved: server.saved, loaded: fields };
  return fields === form.loaded ? server : { ...form, saved: server.saved, loaded: server.loaded };
}

/** The first broken rule while the user edits; the API checks again and knows the app's hosts. */
export function blockingProblem(form: BlockingForm) {
  const input = blockingInput(form);
  if ([...input.custom, ...input.whitelist].some((d) => !Hostname.safeParse(d).success))
    return "INVALID_DOMAIN" as const;
  const lists = buildBlocklist(input, []);
  return lists.ok ? null : lists.code;
}
