import { askView } from "../../src/ask";
import { BlockedPage, blockedHost } from "../../src/BlockedPage";
import { mount } from "../../src/mount";
import { parseOrigins } from "../../src/origins";

mount(
  <BlockedPage
    host={blockedHost(location.search)}
    ask={askView}
    appOrigin={parseOrigins(import.meta.env).app}
  />,
);
