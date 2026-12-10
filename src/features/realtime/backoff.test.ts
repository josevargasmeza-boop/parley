import { describe, expect, it } from "vitest";
import { computeBackoff, DEFAULT_BACKOFF } from "./backoff";

describe("computeBackoff (exponential + jitter)", () => {
  it("grows exponentially: the ceiling doubles each attempt", () => {
    const max = (attempt: number) => computeBackoff(attempt, DEFAULT_BACKOFF, () => 1);
    expect([0, 1, 2, 3, 4].map(max)).toEqual([1000, 2000, 4000, 8000, 16000]);
  });

  it("never exceeds maxMs", () => {
    expect(computeBackoff(20, DEFAULT_BACKOFF, () => 1)).toBe(30_000);
  });

  it("jitter keeps the delay between half the ceiling and the ceiling", () => {
    expect(computeBackoff(3, DEFAULT_BACKOFF, () => 0)).toBe(4000);
    expect(computeBackoff(3, DEFAULT_BACKOFF, () => 0.5)).toBe(6000);
    for (let i = 0; i < 200; i++) {
      const d = computeBackoff(2, DEFAULT_BACKOFF);
      expect(d).toBeGreaterThanOrEqual(2000);
      expect(d).toBeLessThanOrEqual(4000);
    }
  });

  it("spreads clients out (different random values → different delays)", () => {
    const delays = new Set(Array.from({ length: 50 }, () => computeBackoff(4)));
    expect(delays.size).toBeGreaterThan(10);
  });
});
