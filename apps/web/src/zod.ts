import { z } from "zod";

// Zod tries `eval` to be faster, which the security policy of a release refuses
// (packages/config/src/release.ts). Schemas read this setting when they are made.
z.config({ jitless: true });
