import { describe, expect, it } from "vitest";
import { bbjFeeCents, commissionWaterfall, graceDue, qualifiesBbj, splitBbj } from "../src/bbj.ts";

describe("bad beat and settlement", () => {
  it("charges a separate fee only on pots of at least 10 big blinds", () => {
    expect(bbjFeeCents(900, 100)).toBe(0);
    expect(bbjFeeCents(1_000, 100)).toBe(60);
    expect(bbjFeeCents(100_000, 5_000)).toBe(150);
  });

  it("pays 40/25/20/15 and keeps the remainder in the pool", () => {
    const split = splitBbj(1_000, 2);
    expect(split.loser).toBe(400);
    expect(split.winner).toBe(250);
    expect(split.eachOther).toBe(100);
    expect(split.reseed).toBe(150);
    expect(split.loser + split.winner + split.eachOther * 2 + split.reseed).toBe(1_000);
  });

  it("qualifies aces full of jacks and not a smaller full house", () => {
    const acesFull = qualifiesBbj("NLH", [12, 25], [11, 24, 10, 9, 8], 4);
    expect(acesFull).toBe(true);
    expect(qualifiesBbj("NLH", [11, 24], [0, 1, 2, 5, 6], 4)).toBe(false);
    expect(qualifiesBbj("NLH", [12, 25], [11, 24, 10, 9, 8], 3)).toBe(false);
  });

  it("walks the rake up the agent line without paying more than the rake", () => {
    const paid = commissionWaterfall(100, [20, 50]);
    expect(paid).toEqual([20, 40]);
    expect(paid.reduce((sum, n) => sum + n, 0)).toBeLessThanOrEqual(100);
  });

  it("expires disconnect, bust, and away timers", () => {
    expect(graceDue(1_000, 61_000, 60_000)).toBe(true);
    expect(graceDue(1_000, 30_000, 60_000)).toBe(false);
    expect(graceDue(null, 99_000, 30_000)).toBe(false);
  });
});