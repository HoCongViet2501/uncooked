import { askView } from "../../src/ask";
import { BlockedPage } from "../../src/BlockedPage";
import { mount } from "../../src/mount";
import { parseOrigins } from "../../src/origins";
import { blockedHost, movedTo } from "../../src/rules";

const host = blockedHost(location.search);
// Loading this page again, or coming back to it, is not opening the site again (SIG-02).
if (host !== null) history.replaceState(null, "", movedTo(location.pathname, host));

mount(<BlockedPage host={host} ask={askView} appOrigin={parseOrigins(import.meta.env).app} />);
