/**
 * Bounds for generated tasks, shared by playbooks (M3) and the planner output schema
 * (GeneratedTask, M8) so they cannot drift apart.
 */
export const TASK_LIMITS = {
  TIMEBOX_MIN: 5,
  TIMEBOX_MAX: 90,
  QUIZ_QUESTIONS_MIN: 2,
  QUIZ_QUESTIONS_MAX: 5,
  TITLE_CHARS: 80,
  WHY_CHARS: 160,
  INSTRUCTIONS_MAX: 6,
  INSTRUCTION_CHARS: 240,
  ACCEPTANCE_MAX: 4,
  ACCEPTANCE_CHARS: 200,
} as const;

/** BOARD-05: lines of the debt log on the record page. */
export const BOARD = { RECORD_LIMIT: 50 } as const;
