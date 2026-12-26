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
