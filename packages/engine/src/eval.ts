import { cardRank, cardSuit, combinations } from "./cards.js";

/**
 * Comparable hand score. Higher wins.
 * The top digit is the category so a straight flush always beats quads.
 * Kickers are base-15 digits. All math stays on safe integers.
 */
const BASE = 15;

export type HandCategory =
  | "high"
  | "pair"
  | "two-pair"
  | "trips"
  | "straight"
  | "flush"
  | "full-house"
  | "quads"
  | "straight-flush";

const CAT_INDEX: Record<HandCategory, number> = {
  high: 0,
  pair: 1,
  "two-pair": 2,
  trips: 3,
  straight: 4,
  flush: 5,
  "full-house": 6,
  quads: 7,
  "straight-flush": 8,
};

export interface HandValue {
  score: number;
  category: HandCategory;
  /** Primary ranks, high to low, ace-high straight uses 14. Wheel uses 5 (or 9 in short deck). */
  ranks: number[];
  straightHigh: number;
}

function pack(category: number, kickers: number[]): number {
  const padded = kickers.slice(0, 5);
  while (padded.length < 5) padded.push(0);
  let score = category;
  for (let i = 0; i < 5; i++) score = score * BASE + padded[i]!;
  return score;
}

function categoryPlace(category: HandCategory, shortDeck: boolean): number {
  const index = CAT_INDEX[category];
  if (!shortDeck) return index;
  // Short deck: flush outranks a full house. Trips still lose to a straight.
  if (category === "flush") return CAT_INDEX["full-house"];
  if (category === "full-house") return CAT_INDEX.flush;
  return index;
}

/** Exact 5-card value. */
export function evaluate5(cards: readonly number[], shortDeck = false): HandValue {
  if (cards.length !== 5) throw new Error("evaluate5 needs 5 cards");
  const seen = new Set<number>();
  for (const card of cards) {
    if (seen.has(card)) throw new Error("duplicate card");
    seen.add(card);
  }
  const ranks = cards.map(cardRank).sort((a, b) => b - a);
  const suits = cards.map(cardSuit);
  const flush = suits.every((suit) => suit === suits[0]);
  const counts = new Map<number, number>();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const unique = [...new Set(ranks)];

  let straightHigh = 0;
  if (unique.length === 5) {
    if (unique[0]! - unique[4]! === 4) straightHigh = unique[0]!;
    if (!shortDeck && unique[0] === 14 && unique[1] === 5 && unique[4] === 2) straightHigh = 5;
    if (shortDeck && unique[0] === 14 && unique[1] === 9 && unique[4] === 6) straightHigh = 9;
  }

  let category: HandCategory = "high";
  let kickers: number[] = unique;
  if (flush && straightHigh) {
    category = "straight-flush";
    kickers = [straightHigh];
  } else if (groups[0]![1] === 4) {
    category = "quads";
    kickers = [groups[0]![0], groups[1]![0]];
  } else if (groups[0]![1] === 3 && groups[1]![1] === 2) {
    category = "full-house";
    kickers = [groups[0]![0], groups[1]![0]];
  } else if (flush) {
    category = "flush";
    kickers = unique;
  } else if (straightHigh) {
    category = "straight";
    kickers = [straightHigh];
  } else if (groups[0]![1] === 3) {
    category = "trips";
    kickers = groups.map((group) => group[0]);
  } else if (groups[0]![1] === 2 && groups[1]![1] === 2) {
    category = "two-pair";
    kickers = [groups[0]![0], groups[1]![0], groups[2]![0]];
  } else if (groups[0]![1] === 2) {
    category = "pair";
    kickers = groups.map((group) => group[0]);
  }

  return {
    score: pack(categoryPlace(category, shortDeck), kickers),
    category,
    ranks: kickers,
    straightHigh,
  };
}

export function handTitle(value: HandValue): string {
  if (value.category === "straight-flush" && value.straightHigh === 14) return "Royal Flush";
  switch (value.category) {
    case "straight-flush":
      return "Straight Flush";
    case "quads":
      return "Four of a Kind";
    case "full-house":
      return "Full House";
    case "flush":
      return "Flush";
    case "straight":
      return "Straight";
    case "trips":
      return "Three of a Kind";
    case "two-pair":
      return "Two Pair";
    case "pair":
      return "Pair";
    default:
      return "High Card";
  }
}

/** Best 5-card hand from 2 hole + 5 board (NLH / short deck). */
export function bestHoldem(hole: readonly number[], board: readonly number[], shortDeck = false): HandValue {
  const all = [...hole, ...board];
  let best: HandValue | null = null;
  for (const five of combinations(all, 5)) {
    const value = evaluate5(five, shortDeck);
    if (!best || value.score > best.score) best = value;
  }
  if (!best) throw new Error("no holdem hand");
  return best;
}

/**
 * Pot-limit Omaha: exactly 2 hole cards and exactly 3 community cards.
 * Never 1+4, never the board alone, never 3 from the hand.
 */
export function bestOmaha(hole: readonly number[], board: readonly number[]): HandValue {
  if (board.length < 5) throw new Error("omaha needs a full board");
  if (hole.length < 4) throw new Error("omaha needs at least 4 hole cards");
  let best: HandValue | null = null;
  for (const fromHole of combinations(hole, 2)) {
    for (const fromBoard of combinations(board, 3)) {
      const value = evaluate5([...fromHole, ...fromBoard], false);
      if (!best || value.score > best.score) best = value;
    }
  }
  if (!best) throw new Error("no omaha hand");
  return best;
}

export type Variant = "NLH" | "PLO4" | "PLO5" | "PLO6" | "SD6";

export function holeCount(variant: Variant): number {
  if (variant === "PLO4") return 4;
  if (variant === "PLO5") return 5;
  if (variant === "PLO6") return 6;
  return 2;
}

export function bestHand(variant: Variant, hole: readonly number[], board: readonly number[]): HandValue {
  if (variant === "PLO4" || variant === "PLO5" || variant === "PLO6") return bestOmaha(hole, board);
  return bestHoldem(hole, board, variant === "SD6");
}
