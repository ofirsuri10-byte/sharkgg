import { randomInt } from "node:crypto";
import type { IntRng } from "./cards.js";

export function nextLiveSeat(maxSeats: number, from: number, live: readonly number[]): number | null {
  const set = new Set(live);
  for (let step = 1; step <= maxSeats; step++) {
    const seat = (from + step) % maxSeats;
    if (set.has(seat)) return seat;
  }
  return null;
}

export interface BlindAssignment {
  button: number;
  /** -1 when the small blind is dead (nobody posts it). */
  sb: number;
  bb: number;
}

/**
 * Dead-button movement for 3+ handed play, and heads-up special rules.
 *
 * 3 or more live players: the button advances exactly one physical seat and may
 * land on an empty or sitting-out seat (dead button). The big blind always
 * moves to the next live player after the previous big blind, so the same
 * player does not post the big blind twice. If the first live seat after the
 * button is that big blind, the small blind is dead and nobody posts it.
 *
 * Heads-up: the button is the small blind. The previous big blind becomes the
 * button when they are still live, which keeps the 3→2 transition from making
 * them post the big blind twice. The dealer acts first preflop and last postflop.
 */
export function advanceBlinds(
  maxSeats: number,
  button: number,
  live: readonly number[],
  lastBb: number | null,
): BlindAssignment {
  if (live.length < 2) throw new Error("need two live players");
  if (live.length === 2) {
    let sb: number;
    if (lastBb !== null && live.includes(lastBb)) sb = lastBb;
    else if (live.includes(button)) sb = button;
    else sb = nextLiveSeat(maxSeats, button, live)!;
    const bb = nextLiveSeat(maxSeats, sb, live)!;
    return { button: sb, sb, bb };
  }
  if (lastBb === null) {
    const sb = nextLiveSeat(maxSeats, button, live)!;
    const bb = nextLiveSeat(maxSeats, sb, live)!;
    return { button, sb, bb };
  }
  const newButton = (button + 1) % maxSeats;
  const bb = nextLiveSeat(maxSeats, lastBb, live)!;
  const sb = nextLiveSeat(maxSeats, newButton, live)!;
  if (sb === bb) return { button: newButton, sb: -1, bb };
  return { button: newButton, sb, bb };
}

/** CSPRNG Fisher-Yates source. Live shuffles must use this, never Math.random. */
export function secureRng(): IntRng {
  return {
    nextInt(maxExclusive: number): number {
      if (maxExclusive <= 1) return 0;
      return randomInt(0, maxExclusive);
    },
  };
}
