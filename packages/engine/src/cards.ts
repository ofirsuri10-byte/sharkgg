/** Card id 0..51. Rank is (id % 13) + 2 where 14 is Ace. Suit is floor(id / 13): s h d c. */

export const RANK_CHARS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"] as const;
export const SUIT_CHARS = ["s", "h", "d", "c"] as const;

export function cardRank(card: number): number {
  return (card % 13) + 2;
}

export function cardSuit(card: number): number {
  return Math.floor(card / 13);
}

export function makeCard(rank: number, suit: number): number {
  return suit * 13 + (rank - 2);
}

export function cardLabel(card: number): string {
  return `${RANK_CHARS[card % 13]}${SUIT_CHARS[cardSuit(card)]}`;
}

export function fullDeck(shortDeck: boolean): number[] {
  const deck: number[] = [];
  for (let id = 0; id < 52; id++) {
    if (shortDeck && cardRank(id) < 6) continue;
    deck.push(id);
  }
  return deck;
}

export interface IntRng {
  nextInt(maxExclusive: number): number;
}

export function shuffleInPlace(deck: number[], rng: IntRng): void {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
}

/** Deterministic integer LCG. Not used for live shuffles. */
export function lcg(seed: number): IntRng {
  let state = seed >>> 0;
  return {
    nextInt(maxExclusive: number): number {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      if (maxExclusive <= 1) return 0;
      return state % maxExclusive;
    },
  };
}

export function combinations<T>(items: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const acc: T[] = [];
  const walk = (start: number): void => {
    if (acc.length === k) {
      out.push(acc.slice());
      return;
    }
    for (let i = start; i < items.length; i++) {
      acc.push(items[i]!);
      walk(i + 1);
      acc.pop();
    }
  };
  walk(0);
  return out;
}

export function assertChip(n: number, label: string): void {
  if (!Number.isInteger(n) || Number.isNaN(n)) {
    throw new Error(`${label} is not an integer`);
  }
  if (n < 0) throw new Error(`${label} is negative`);
}
