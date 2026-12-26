import { GRADING, VERIFIER_DEFAULTS } from "@repo/config";
import type { Rubric, VerifyMethod } from "./schema";

/**
 * Tags every algorithm interview draws from, as slugs of LeetCode's own statistics (checked
 * 2026-12-26). A tag missing from a user's statistics means no solved problem (ONB-10).
 */
export const LEETCODE_CORE_TAGS: readonly string[] = [
  "array",
  "string",
  "hash-table",
  "two-pointers",
  "sliding-window",
  "stack",
  "linked-list",
  "binary-search",
  "sorting",
  "binary-tree",
  "depth-first-search",
  "breadth-first-search",
  "graph",
  "greedy",
  "backtracking",
  "dynamic-programming",
];

/** Free easy problems for the timed part of the placement test (checked 2026-12-26). */
export const LEETCODE_EASY_PROBLEMS: readonly { slug: string; title: string }[] = [
  { slug: "two-sum", title: "Two Sum" },
  { slug: "valid-parentheses", title: "Valid Parentheses" },
  { slug: "merge-two-sorted-lists", title: "Merge Two Sorted Lists" },
  { slug: "best-time-to-buy-and-sell-stock", title: "Best Time to Buy and Sell Stock" },
  { slug: "valid-palindrome", title: "Valid Palindrome" },
  { slug: "invert-binary-tree", title: "Invert Binary Tree" },
  { slug: "valid-anagram", title: "Valid Anagram" },
  { slug: "binary-search", title: "Binary Search" },
  { slug: "flood-fill", title: "Flood Fill" },
  { slug: "maximum-depth-of-binary-tree", title: "Maximum Depth of Binary Tree" },
  { slug: "contains-duplicate", title: "Contains Duplicate" },
  { slug: "reverse-linked-list", title: "Reverse Linked List" },
  { slug: "majority-element", title: "Majority Element" },
  { slug: "missing-number", title: "Missing Number" },
  { slug: "move-zeroes", title: "Move Zeroes" },
];

/** Replaces leetcode_ac while LeetCode does not answer (VER-10). */
export const SOLUTION_EXPLANATION: { method: VerifyMethod & { type: "ai_text" }; rubric: Rubric } =
  {
    method: {
      type: "ai_text",
      rubricId: "solution_explanation",
      minWords: GRADING.FALLBACK_MIN_WORDS,
      maxPasteChars: VERIFIER_DEFAULTS.AI_TEXT_MAX_PASTE_CHARS,
    },
    rubric: {
      id: "solution_explanation",
      criteria: [
        {
          name: "correct_approach",
          weight: 50,
          passHint: "The described algorithm solves this exact problem, including edge cases.",
        },
        {
          name: "complexity",
          weight: 25,
          passHint: "Time and space complexity are stated, correct and justified.",
        },
        {
          name: "own_solution",
          weight: 25,
          passHint: "It walks through concrete steps of an implementation, not generalities.",
        },
      ],
      passScore: 70,
    },
  };
