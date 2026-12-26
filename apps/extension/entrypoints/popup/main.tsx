import { askView } from "../../src/ask";
import { mount } from "../../src/mount";
import { parseOrigins } from "../../src/origins";
import { App } from "./App";

mount(<App ask={askView} appOrigin={parseOrigins(import.meta.env).app} />);
