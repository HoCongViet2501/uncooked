import type { BoardStore } from "./board/board-store";
import type { PlacementStore } from "./placement-store";
import type { ScheduleStore } from "./schedule-store";
import type { SigningStore } from "./signing-store";
import type { SourcesStore } from "./sources-store";
import type { WorkDeps } from "./work/deps";
import type { WorkStore } from "./work/work-store";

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
const signing: SigningStore = {
  getBlocklist: async () => null,
  saveBlocklist: unused,
  getDevices: async () => [],
  sign: unused,
};
const work: WorkStore = {
  loadWork: async () => null,
  saveWork: unused,
  offTaskOf: unused,
  loadSubmission: unused,
  claimTask: unused,
  claimSubmission: unused,
  releaseSubmission: unused,
  claimAppeal: unused,
  retryAppeal: unused,
  hasQuiz: unused,
  askedQuestions: unused,
  addQuiz: unused,
  saveQuiz: unused,
  connection: unused,
  usedCommits: unused,
  countImages: unused,
  createUpload: unused,
  readImage: unused,
  dueGrading: unused,
};
const tasks: WorkDeps = {
  work,
  engine: { loadPlanning: async () => null, readPool: async () => [] },
  recentAccepted: unused,
  commits: unused,
  gradeText: unused,
  gradeImage: unused,
  writeTaskQuiz: unused,
  random: () => 0,
  now: () => "2026-12-07T13:00:00.000Z",
  emit: () => {},
  log: () => {},
};
const board: BoardStore = {
  taskTexts: async () => [],
  streak: async () => ({ current: 0, best: 0 }),
  record: unused,
  reports: async () => [],
};
/** Step 3 to 8 dependencies for tests that do not reach them (sources, placement and schedule tests cover them). */
export const step3 = {
  tasks,
  board,
  devices: { connect: unused, seen: unused, beat: unused, recordBudget: unused },
  locks: { loadLocks: async () => null, saveUnlock: unused },
  exits: {
    byUser: async () => ({ otherSeenAt: null, contract: null }),
    byToken: async () => null,
    end: unused,
  },
  aiCalls: { take: async () => true },
  accounts: { filesOf: unused, orphans: unused, remove: unused, deleteUser: unused },
  terms: { loadTerms: async () => null, saveTerms: unused },
  sources,
  placements,
  schedules,
  signing,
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
