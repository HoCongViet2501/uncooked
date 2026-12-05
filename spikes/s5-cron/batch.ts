/** FNV-1a 32-bit hash. Deterministic, no Math.random (same spirit as packages/core). */
function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** When to call the LLM for this user: settledAt + a stable offset in [0, spreadMin) minutes (PLAN_SPREAD_MIN). */
export function planAfter(userId: string, settledAt: string, spreadMin: number): string {
  const offsetMs = fnv1a(userId) % (spreadMin * 60_000);
  return new Date(Date.parse(settledAt) + offsetMs).toISOString();
}

/** Wrap fetch to count subrequests made through it. */
export function countingFetch(inner: typeof fetch): { fetch: typeof fetch; count(): number } {
  let n = 0;
  const wrapped = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    n++;
    return inner(input, init);
  }) as typeof fetch;
  return { fetch: wrapped, count: () => n };
}
