/**
 * Bounds for generated tasks, shared by playbooks (M3) and the planner output schema
 * (GeneratedTask, M8) so they cannot drift apart.
 */
export const TASK_LIMITS = {
  TIMEBOX_MIN: 5,
  TIMEBOX_MAX: 90,
  QUIZ_QUESTIONS_MIN: 2,
  QUIZ_QUESTIONS_MAX: 5,
} as const;
