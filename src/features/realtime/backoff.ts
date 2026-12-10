export type BackoffOptions = {
  /** Delay for the first retry, in ms. */
  baseMs: number;
  /** Upper bound for any single delay, in ms. */
  maxMs: number;
  /** Growth factor per attempt. */
  factor: number;
};

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 1_000, maxMs: 30_000, factor: 2 };

/**
 * Exponential backoff with "equal jitter" (see the AWS Architecture Blog post
 * "Exponential Backoff and Jitter"):
 *
 *   ceiling = min(maxMs, baseMs * factor^attempt)
 *   delay   = random(ceiling / 2 … ceiling)
 *
 * Exponential growth stops us hammering a struggling server; the jitter spreads
 * thousands of clients out so they don't all reconnect in the same instant
 * (the "thundering herd") after an outage. Keeping half of the ceiling as a
 * floor means retries never collapse to ~0 ms.
 *
 * attempt 0 → 0.5–1s, 1 → 1–2s, 2 → 2–4s, 3 → 4–8s, 4 → 8–16s, 5+ → 15–30s
 */
export function computeBackoff(attempt: number, options: BackoffOptions = DEFAULT_BACKOFF, random: () => number = Math.random): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const ceiling = Math.min(options.maxMs, options.baseMs * Math.pow(options.factor, safeAttempt));
  const floor = ceiling / 2;
  return Math.round(floor + random() * (ceiling - floor));
}
