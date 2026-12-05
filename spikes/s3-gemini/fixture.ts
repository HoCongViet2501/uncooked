export type Candidate = {
  candidateId: string;
  slug: string;
  title: string;
  difficulty: "easy" | "medium" | "hard";
  tags: string[];
};

const raw: [string, string, Candidate["difficulty"], string[]][] = [
  ["two-sum", "Two Sum", "easy", ["array", "hash-table"]],
  ["valid-palindrome", "Valid Palindrome", "easy", ["two-pointers", "string"]],
  ["two-sum-ii-input-array-is-sorted", "Two Sum II - Input Array Is Sorted", "medium", ["two-pointers", "binary-search"]],
  ["3sum", "3Sum", "medium", ["two-pointers", "sorting"]],
  ["container-with-most-water", "Container With Most Water", "medium", ["two-pointers", "greedy"]],
  ["trapping-rain-water", "Trapping Rain Water", "hard", ["two-pointers", "dynamic-programming", "stack"]],
  ["move-zeroes", "Move Zeroes", "easy", ["two-pointers", "array"]],
  ["sort-colors", "Sort Colors", "medium", ["two-pointers", "sorting"]],
  ["remove-duplicates-from-sorted-array", "Remove Duplicates from Sorted Array", "easy", ["two-pointers", "array"]],
  ["longest-substring-without-repeating-characters", "Longest Substring Without Repeating Characters", "medium", ["sliding-window", "hash-table"]],
  ["minimum-window-substring", "Minimum Window Substring", "hard", ["sliding-window", "hash-table"]],
  ["climbing-stairs", "Climbing Stairs", "easy", ["dynamic-programming"]],
  ["house-robber", "House Robber", "medium", ["dynamic-programming"]],
  ["coin-change", "Coin Change", "medium", ["dynamic-programming", "breadth-first-search"]],
  ["longest-increasing-subsequence", "Longest Increasing Subsequence", "medium", ["dynamic-programming", "binary-search"]],
  ["unique-paths", "Unique Paths", "medium", ["dynamic-programming", "math"]],
  ["word-break", "Word Break", "medium", ["dynamic-programming", "trie"]],
  ["edit-distance", "Edit Distance", "medium", ["dynamic-programming", "string"]],
  ["longest-common-subsequence", "Longest Common Subsequence", "medium", ["dynamic-programming", "string"]],
  ["partition-equal-subset-sum", "Partition Equal Subset Sum", "medium", ["dynamic-programming"]],
  ["maximum-subarray", "Maximum Subarray", "medium", ["dynamic-programming", "divide-and-conquer"]],
  ["best-time-to-buy-and-sell-stock", "Best Time to Buy and Sell Stock", "easy", ["array", "dynamic-programming"]],
  ["valid-parentheses", "Valid Parentheses", "easy", ["stack", "string"]],
  ["merge-intervals", "Merge Intervals", "medium", ["array", "sorting"]],
  ["number-of-islands", "Number of Islands", "medium", ["depth-first-search", "breadth-first-search"]],
  ["binary-search", "Binary Search", "easy", ["binary-search"]],
  ["search-in-rotated-sorted-array", "Search in Rotated Sorted Array", "medium", ["binary-search"]],
  ["kth-largest-element-in-an-array", "Kth Largest Element in an Array", "medium", ["heap", "quickselect"]],
  ["top-k-frequent-elements", "Top K Frequent Elements", "medium", ["hash-table", "heap"]],
  ["product-of-array-except-self", "Product of Array Except Self", "medium", ["array", "prefix-sum"]],
];

export const POOL: Candidate[] = raw.map(([slug, title, difficulty, tags]) => ({
  candidateId: `lc:${slug}`,
  slug,
  title,
  difficulty,
  tags,
}));

/** Synthetic planning context. Contains only task data, no device usage (rule 11). */
export const CONTEXT = {
  date: "2026-12-07",
  goal: {
    statement: "Sẵn sàng phỏng vấn thuật toán vòng 1",
    metric: "LeetCode medium giải được trong 35 phút",
    target: "70% medium ngẫu nhiên trong 35 phút, 150 bài đã giải",
    deadline: "2027-03-15",
  },
  roadmapWeek: { index: 3, focus: ["two-pointers", "dynamic-programming"] },
  level: "Giải medium two-pointers trong khoảng 45 phút; dp mới ở mức easy",
  weakAreas: ["two-pointers", "dp"],
  last7Days: [
    { date: "2026-12-04", slug: "valid-palindrome", result: "passed" },
    { date: "2026-12-05", slug: "3sum", result: "failed", note: "quá timebox, quiz sai câu độ phức tạp" },
    { date: "2026-12-06", slug: "climbing-stairs", result: "passed" },
  ],
  openDebt: 1,
  tasksNeeded: 2,
};
