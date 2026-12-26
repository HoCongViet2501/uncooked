import type { PlacementStore } from "./placement-store";
import type { ScheduleStore } from "./schedule-store";
import type { SourcesStore } from "./sources-store";

const unused = async () => {
  throw new Error("unused");
};
const sources: SourcesStore = {
  getSources: async () => ({ connections: [], materials: [], roadmap: [], placementDone: false }),
  saveConnection: unused,
  addMaterial: unused,
  readMaterial: unused,
  saveOutline: unused,
  removeMaterial: unused,
  saveRoadmap: unused,
  clearRoadmap: unused,
};
const placements: PlacementStore = {
  getPlacement: unused,
  createPlacement: unused,
  deletePlacement: unused,
  discardUnfinished: unused,
  saveResult: unused,
};
const schedules: ScheduleStore = {
  getSchedule: async () => ({ windows: [], protectedBlocks: [], estimate: null }),
  saveSchedule: unused,
  saveEstimate: unused,
  extendDeadline: unused,
};
/** Step 3 to 6 dependencies for tests that do not reach them (sources, placement and schedule tests cover them). */
export const step3 = {
  sources,
  placements,
  schedules,
  estimateHours: unused,
  random: () => 0,
  writePlacement: unused,
  leetcodeStats: unused,
  recentAccepted: unused,
  newCode: () => "code",
  leetcodeProfile: unused,
  githubUsername: unused,
  publicRepo: unused,
  readPdf: unused,
  outlineMaterial: unused,
  planRoadmap: unused,
};
