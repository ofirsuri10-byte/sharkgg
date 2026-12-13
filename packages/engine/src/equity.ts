import type { IntRng } from "./cards.js";
import { combinations } from "./cards.js";
import { bestHand, type Variant } from "./eval.js";

export interface EquitySeat {
  seat: number;
  hole: readonly number[];
}

/**
 * Win equity in hundredths of a percent. 8787 means 87.87%.
 * Ties split the board. Exact enumeration when the tree is small; otherwise
 * an integer-sampled Monte Carlo. Chip math never uses these ratios.
 */
export function equityHundredths(
  variant: Variant,
  seats: readonly EquitySeat[],
  board: readonly number[],
  deck: readonly number[],
  rng: IntRng,
): Record<number, number> {
  const need = 5 - board.length;
  if (need < 0) throw new Error("board too long");
  const used = new Set<number>([...board, ...seats.flatMap((seat) => seat.hole)]);
  const remaining = deck.filter((card) => !used.has(card));
  const scoreBoard = (extra: readonly number[]): number[] => {
    const full = [...board, ...extra];
    return seats.map((seat) => bestHand(variant, seat.hole, full).score);
  };

  const exactLimit = variant === "PLO4" || variant === "PLO5" || variant === "PLO6" ? 800 : 20000;
  const space = need === 0 ? 1 : combinationCount(remaining.length, need);
  const useExact = space <= exactLimit;

  const points = new Map<number, number>();
  for (const seat of seats) points.set(seat.seat, 0);
  let trials = 0;

  const add = (scores: number[]): void => {
    let best = -1;
    for (const score of scores) if (score > best) best = score;
    const winners: number[] = [];
    scores.forEach((score, index) => {
      if (score === best) winners.push(index);
    });
    // 10000 points per trial, split evenly, remainder to the earliest seat.
    const share = Math.floor(10000 / winners.length);
    let rem = 10000 - share * winners.length;
    for (const index of winners) {
      const seat = seats[index]!.seat;
      points.set(seat, (points.get(seat) ?? 0) + share + (rem > 0 ? 1 : 0));
      if (rem > 0) rem -= 1;
    }
    trials += 1;
  };

  if (need === 0) {
    add(scoreBoard([]));
  } else if (useExact) {
    for (const extra of combinations(remaining, need)) add(scoreBoard(extra));
  } else {
    const samples = 4000;
    const hand = remaining.slice();
    for (let sample = 0; sample < samples; sample++) {
      for (let i = 0; i < need; i++) {
        const j = i + rng.nextInt(hand.length - i);
        const tmp = hand[i]!;
        hand[i] = hand[j]!;
        hand[j] = tmp;
      }
      add(scoreBoard(hand.slice(0, need)));
    }
  }

  const out: Record<number, number> = {};
  const total = trials * 10000;
  let assigned = 0;
  const list = seats.map((seat) => {
    const raw = Math.floor(((points.get(seat.seat) ?? 0) * 10000) / total);
    assigned += raw;
    return { seat: seat.seat, raw };
  });
  // Largest remainder so the displayed hundredths sum to 10000.
  let leftover = 10000 - assigned;
  const ranked = list
    .map((row, index) => ({
      index,
      frac: ((points.get(row.seat) ?? 0) * 10000) % total,
    }))
    .sort((a, b) => b.frac - a.frac);
  for (const row of ranked) {
    if (leftover <= 0) break;
    list[row.index]!.raw += 1;
    leftover -= 1;
  }
  for (const row of list) out[row.seat] = row.raw;
  return out;
}

function combinationCount(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 0; i < k; i++) {
    result = Math.floor((result * (n - i)) / (i + 1));
  }
  return result;
}
