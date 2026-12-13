import { describe, expect, it } from "vitest";
import { strengthLabel } from "./strength";

describe("hand strength label", () => {
  it("names a preflop pair of aces and a made flush", () => {
    expect(strengthLabel("NLH", [12, 25], [])).toBe("Pair of Aces");
    expect(strengthLabel("NLH", [12, 11], [10, 9, 7])).toBe("Flush");
  });
});
