import { bestHand, type Variant } from "@sharkgg/engine";

/** Separate from rake. Pots under 10 big blinds pay nothing. */
export function bbjFeeCents(pot: number, bigBlind: number): number {
  if (!Number.isInteger(pot) || !Number.isInteger(bigBlind) || bigBlind <= 0 || pot < bigBlind * 10) return 0;
  const bps = bigBlind >= 5_000 ? 300 : bigBlind >= 1_000 ? 1_000 : bigBlind >= 200 ? 2_000 : 6_000;
  return Math.floor((bigBlind * bps) / 10_000);
}

export function qualifiesBbj(variant: Variant, hole: readonly number[], board: readonly number[], dealt: number): boolean {
  if (dealt < 4 || board.length < 5 || hole.length < 2) return false;
  let value;
  try {
    value = bestHand(variant, hole, board);
  } catch {
    return false;
  }
  if (variant === "PLO4" || variant === "PLO5" || variant === "PLO6") {
    return value.category === "quads" && (value.ranks[0] ?? 0) >= 13;
  }
  if (value.category === "straight-flush" || value.category === "quads") return true;
  return value.category === "full-house" && value.ranks[0] === 14 && (value.ranks[1] ?? 0) >= 11;
}

/** 40% loser, 25% winner, 20% table share, 15% stays in the pool. */
export function splitBbj(pool: number, others: number): { loser: number; winner: number; eachOther: number; reseed: number } {
  const loser = Math.floor(pool * 40 / 100);
  const winner = Math.floor(pool * 25 / 100);
  const table = Math.floor(pool * 20 / 100);
  const seats = Math.max(1, others);
  const eachOther = Math.floor(table / seats);
  const reseed = pool - loser - winner - eachOther * seats;
  return { loser, winner, eachOther, reseed };
}

/** Closest agent first. Each takes a percent of the rake still left. */
export function commissionWaterfall(rake: number, shares: readonly number[]): number[] {
  let left = rake;
  return shares.map((share) => {
    const take = Math.floor((left * share) / 100);
    left -= take;
    return take;
  });
}

export function graceDue(since: number | null, now: number, limitMs: number): boolean {
  return since != null && now - since >= limitMs;
}
