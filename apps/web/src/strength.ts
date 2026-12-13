import { combinations } from "../../../packages/engine/src/cards.ts";
import { bestHand, evaluate5, handTitle, type HandValue } from "../../../packages/engine/src/eval.ts";
import type { Variant } from "../../../packages/shared/protocol";

const PLURAL = ["Twos", "Threes", "Fours", "Fives", "Sixes", "Sevens", "Eights", "Nines", "Tens", "Jacks", "Queens", "Kings", "Aces"];

function pretty(value: HandValue): string {
  if (value.category === "pair") {
    const rank = value.ranks[0] ?? 14;
    return `Pair of ${PLURAL[rank - 2] ?? "Aces"}`;
  }
  if (value.category === "two-pair") return "Two Pair";
  if (value.category === "high") return "High Card";
  return handTitle(value);
}

function rough(cards: readonly number[]): string {
  const counts = new Map<number, number>();
  for (const card of cards) {
    const rank = card % 13;
    counts.set(rank, (counts.get(rank) ?? 0) + 1);
  }
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const top = groups[0];
  if (!top) return "High Card";
  if (top[1] >= 4) return "Four of a Kind";
  if (top[1] === 3 && (groups[1]?.[1] ?? 0) >= 2) return "Full House";
  if (top[1] === 3) return "Three of a Kind";
  if (top[1] === 2 && (groups[1]?.[1] ?? 0) === 2) return "Two Pair";
  if (top[1] === 2) return `Pair of ${PLURAL[top[0]] ?? "Aces"}`;
  return "High Card";
}

/** Live label for the hero's cards, including streets that are not a full board yet. */
export function strengthLabel(variant: Variant, hole: readonly number[], board: readonly number[]): string | null {
  if (hole.length === 0) return null;
  const omaha = variant === "PLO4" || variant === "PLO5" || variant === "PLO6";
  try {
    if (omaha && board.length >= 5 && hole.length >= 4) return pretty(bestHand(variant, hole, board));
    if (!omaha && hole.length + board.length >= 5) return pretty(bestHand(variant, hole, board));
  } catch {
    return rough([...hole, ...board]);
  }
  return rough([...hole, ...board]);
}

/** The five cards that make the best hand, used to dim the rest at showdown. */
export function bestFive(variant: Variant, hole: readonly number[], board: readonly number[]): number[] {
  let bestScore = -1;
  let best: number[] = [];
  const consider = (five: number[], shortDeck: boolean) => {
    const value = evaluate5(five, shortDeck);
    if (value.score > bestScore) {
      bestScore = value.score;
      best = five;
    }
  };
  if (variant === "PLO4" || variant === "PLO5") {
    if (board.length < 5 || hole.length < 4) return [];
    for (const fromHole of combinations(hole, 2)) {
      for (const fromBoard of combinations(board, 3)) consider([...fromHole, ...fromBoard], false);
    }
    return best;
  }
  const all = [...hole, ...board];
  if (all.length < 5) return [];
  for (const five of combinations(all, 5)) consider(five, variant === "SD6");
  return best;
}
