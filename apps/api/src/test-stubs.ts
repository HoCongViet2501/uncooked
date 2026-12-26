import type { SourcesStore } from "./sources-store";

const unused = async () => {
  throw new Error("unused");
};
const sources: SourcesStore = {
  getSources: async () => ({ connections: [], materials: [], roadmap: [] }),
  saveConnection: unused,
  addMaterial: unused,
  readMaterial: unused,
  saveOutline: unused,
  removeMaterial: unused,
  saveRoadmap: unused,
  clearRoadmap: unused,
};
/** Step 3 dependencies for tests that do not reach it (sources.test.ts covers it). */
export const step3 = {
  sources,
  newCode: () => "code",
  leetcodeProfile: unused,
  githubUsername: unused,
  publicRepo: unused,
  readPdf: unused,
  outlineMaterial: unused,
  planRoadmap: unused,
};
